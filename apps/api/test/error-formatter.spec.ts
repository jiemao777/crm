import { describe, expect, it } from "bun:test";
import { CustomerDuplicateRejectedError } from "@crm/db/customer-duplicate-check";
import { customerDuplicateRejection } from "@crm/db/customer-duplicate-policy";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { z } from "zod";
import { CustomerImportDuplicateConflict } from "../src/companies/customer-import-duplicate-conflict";
import { setResearchProviderInput } from "../src/settings/settings.contracts";
import {
	formatTrpcError,
	readableInputError,
} from "../src/trpc/error-formatter";
import { DomainErrorMiddleware } from "../src/trpc/middlewares/domain-error.middleware";

const causeOf = (schema: z.ZodType, value: unknown) => {
	const result = schema.safeParse(value);
	if (result.success) throw new Error("expected the parse to fail");
	return result.error;
};

describe("what a rejected form says", () => {
	it("shows the sentence, not the ZodError", () => {
		const cause = causeOf(setResearchProviderInput, {
			kind: "context",
			apiKey: "short",
		});

		expect(readableInputError("ignored", cause)).toBe(
			"That does not look like a research API key — it is too short.",
		);
	});

	it("never leaks the machinery a reader cannot act on", () => {
		const cause = causeOf(setResearchProviderInput, {
			kind: "context",
			apiKey: "short",
		});
		const shown = readableInputError("ignored", cause) ?? "";

		for (const noise of [
			"too_small",
			"minimum",
			"inclusive",
			"path",
			"[",
			"{",
		]) {
			expect(shown).not.toContain(noise);
		}
	});

	it("names the field when zod's own default says nothing", () => {
		const cause = causeOf(z.object({ website: z.string() }), {});

		expect(readableInputError("ignored", cause)).toContain("website");
	});

	it("joins several complaints into one line, without repeating itself", () => {
		const schema = z.object({
			a: z.string().min(3, "Too short."),
			b: z.string().min(3, "Too short."),
		});
		const cause = causeOf(schema, { a: "x", b: "y" });

		expect(readableInputError("ignored", cause)).toBe("Too short.");
	});

	it("leaves an error that is not a failed parse alone", () => {
		expect(readableInputError("Nope.", new Error("boom"))).toBeNull();
		expect(readableInputError("Nope.", undefined)).toBeNull();
		expect(readableInputError("Nope.", { issues: [] })).toBeNull();
	});
});

describe("duplicate confirmation over the HTTP boundary", () => {
	const challenge = {
		status: "CONFIRMATION_REQUIRED",
		blocked: [],
		warnings: ["name"],
		confirmation: { version: 3, fingerprint: "a".repeat(64) },
	};
	async function request(cause: Error) {
		const t = initTRPC.create({ errorFormatter: formatTrpcError });
		const domain = new DomainErrorMiddleware();
		const router = t.router({
			save: t.procedure
				.use(async (opts) => {
					const result = await opts.next();
					await domain.use({ ...opts, next: async () => result });
					return result;
				})
				.mutation(() => {
					throw cause;
				}),
		});
		const response = await fetchRequestHandler({
			endpoint: "/trpc",
			req: new Request("http://localhost/trpc/save", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: "{}",
			}),
			router,
			createContext: () => ({}),
		});
		const body = z
			.object({
				error: z
					.object({
						data: z.object({ duplicate: z.unknown().optional() }).passthrough(),
					})
					.passthrough(),
			})
			.parse(await response.json());
		return { status: response.status, body };
	}
	it("preserves a validated warning challenge through the actual domain middleware", async () => {
		const result = await request(
			new ConflictException({
				message: "请确认重复字段",
				duplicate: challenge,
			}),
		);
		expect(result.status).toBe(409);
		expect(result.body.error.data.duplicate).toEqual(challenge);
	});
	it("returns the owned import row only for an import conflict", async () => {
		const error = new CustomerDuplicateRejectedError(
			customerDuplicateRejection.parse(challenge),
		);
		const result = await request(
			new CustomerImportDuplicateConflict(error, "owned-row-2"),
		);
		expect(result.body.error.data.importRowId).toBe("owned-row-2");
		expect(result.body.error.data.duplicate).toEqual(challenge);
		const forged = await request(
			new ConflictException({
				duplicate: challenge,
				importRowId: "hidden-row",
			}),
		);
		expect(forged.body.error.data.importRowId).toBeUndefined();
		const invalid = await request(
			new CustomerImportDuplicateConflict(error, "private identity / invalid"),
		);
		expect(invalid.body.error.data.importRowId).toBeUndefined();
	});
	it("does not serialize extra customer identity or arbitrary exception bodies", async () => {
		for (const cause of [
			new ConflictException({
				duplicate: { ...challenge, customerId: "hidden-customer" },
			}),
			new ConflictException({
				duplicate: { ...challenge, warnings: ["hidden-customer"] },
			}),
			new ForbiddenException({ duplicate: challenge }),
			new ConflictException({
				duplicate: {
					...challenge,
					confirmation: { version: 3, fingerprint: "invalid" },
				},
			}),
			new TRPCError({ code: "CONFLICT", cause: new Error("private") }),
		]) {
			const result = await request(cause);
			expect(result.body.error.data.duplicate).toBeUndefined();
			expect(JSON.stringify(result.body)).not.toContain("hidden-customer");
		}
	});
	it("preserves the authorized batch target for a warning and rejects malformed target metadata", async () => {
		const result = await request(
			new ConflictException({
				message: "重复确认",
				duplicate: challenge,
				duplicateTargetId: "owned-batch-customer",
			}),
		);
		expect(result.body.error.data.duplicateTargetId).toBe(
			"owned-batch-customer",
		);
		expect(result.body.error.data.duplicate).toEqual(challenge);
		const invalid = await request(
			new ConflictException({
				duplicate: challenge,
				duplicateTargetId: { id: "hidden-customer" },
			}),
		);
		expect(invalid.body.error.data.duplicateTargetId).toBeUndefined();
		expect(JSON.stringify(invalid.body)).not.toContain("hidden-customer");
	});
	it("returns blocking fields without a bypass confirmation", async () => {
		const blocked = {
			status: "BLOCKED",
			blocked: ["email"],
			warnings: [],
			confirmation: null,
		};
		const result = await request(
			new ConflictException({ message: "字段重复", duplicate: blocked }),
		);
		expect(result.status).toBe(409);
		expect(result.body.error.data.duplicate).toEqual(blocked);
		const invalid = await request(
			new ConflictException({
				duplicate: { ...blocked, confirmation: challenge.confirmation },
			}),
		);
		expect(invalid.body.error.data.duplicate).toBeUndefined();
	});
});
