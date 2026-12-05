import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { auth } from "@crm/auth";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ExpressAdapter } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AuthModule as BetterAuthModule } from "@thallesp/nestjs-better-auth";
import { hashPassword } from "better-auth/crypto";
import { TRPCModule } from "nestjs-trpc";
import { z } from "zod";
import { AccessRouter } from "../src/access/access.router";
import { AccessService } from "../src/access/access.service";
import { AccessAccountsService } from "../src/access/access-accounts.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { CustomerFieldAccessService } from "../src/access/customer-field-access.service";
import { DATABASE } from "../src/database/database.constants";
import { PartnerReviewsRouter } from "../src/partner-reviews/partner-reviews.router";
import { PartnerReviewsService } from "../src/partner-reviews/partner-reviews.service";
import { LogisticsService } from "../src/shipments/logistics.service";
import { logisticsSaveInput } from "../src/shipments/shipments.contracts";
import {
	supplierBankInput,
	supplierSaveInput,
} from "../src/suppliers/suppliers.contracts";
import { SuppliersRouter } from "../src/suppliers/suppliers.router";
import { SuppliersService } from "../src/suppliers/suppliers.service";
import { AuthMiddleware } from "../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../src/trpc/trpc.context";

const target = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(target.hostname !== "127.0.0.1" ||
		!/^\/crm_partner_review_test_[a-z0-9_]+$/.test(target.pathname))
)
	throw new Error(
		"Partner review tests require a dedicated local partner review test database",
	);
const prefix = randomUUID();
const author = prefix + "-author",
	reviewer = prefix + "-reviewer",
	other = prefix + "-other",
	delegate = prefix + "-delegate";
const data = accessDatabase(db),
	access = new AccessService(data);
const suppliers = new SuppliersService(data),
	logistics = new LogisticsService(data);
const reviews = new PartnerReviewsService(data, suppliers, logistics);
const list = (actor: string, kind: "supplier" | "logistics") =>
	reviews.list(actor, { kind, status: "pending", page: 1 });
const decide = async (
	actor: string,
	id: string,
	decision: "approved" | "rejected",
) => {
	const context = await access.requestContext(
		actor,
		"partnerReviews.decide",
		true,
	);
	return withAccess(context, () => reviews.decide(actor, { id, decision }));
};
beforeAll(async () => {
	expect(await db.partnerReviewPolicy.count()).toBe(0);
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
			id: WORKSPACE_ID,
			name: "Approval test",
			slug: "approval-test",
			createdAt: new Date(),
		},
	});
	for (const id of [author, reviewer, other, delegate]) {
		await db.user.create({
			data: { id, name: id, email: id + "@example.test" },
		});
		await db.member.create({
			data: {
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: id === other ? "admin" : "member",
				createdAt: new Date(),
			},
		});
	}
	for (const id of [author, reviewer]) {
		const grants = ["supplier", "logistics", "supplier_bank_account"].flatMap(
			(resource) =>
				(id === author ? ["read", "create", "update"] : ["read"]).map(
					(action) => ({ resource, action, scope: "all" }),
				),
		);
		if (id === reviewer)
			for (const resource of ["supplier", "logistics"])
				grants.push({ resource, action: "approve", scope: "all" });
		await db.accessRole.create({ data: { id, name: id, grants } });
		await db.accessMember.create({ data: { userId: id, roleIds: [id] } });
	}
	await db.partnerReviewPolicy.create({
		data: { id: WORKSPACE_ID },
	});
});
afterAll(async () => {
	await db.partnerReview.deleteMany({
		where: { applicantId: { in: [author, other] } },
	});
	await db.partnerReviewPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	await db.supplierBankAccount.deleteMany({
		where: { supplier: { code: { startsWith: prefix } } },
	});
	await db.supplier.deleteMany({ where: { code: { startsWith: prefix } } });
	await db.logisticsCompany.deleteMany({
		where: { code: { startsWith: prefix } },
	});
	await db.accessAudit.deleteMany({
		where: { actorId: { in: [author, other, reviewer] } },
	});
	await db.accessMember.deleteMany({
		where: { userId: { in: [author, reviewer, delegate] } },
	});
	await db.accessRole.deleteMany({ where: { name: { startsWith: prefix } } });
	await db.member.deleteMany({
		where: { id: { in: [author, reviewer, other, delegate] } },
	});
	await db.user.deleteMany({
		where: { id: { in: [author, reviewer, other, delegate] } },
	});
	await db.$disconnect();
});
for (const kind of ["supplier", "logistics"] as const) {
	test(
		kind +
			" requires a designated reviewer and preserves the last approved revision",
		async () => {
			const code = prefix + kind;
			const save = (
				actor: string,
				name: string,
				revision?: { id: string; version: number },
			) => {
				const common = { code, name, ...revision };
				return kind === "supplier"
					? suppliers.save(
							actor,
							supplierSaveInput.parse({ ...common, status: "lead" }),
						)
					: logistics.save(actor, logisticsSaveInput.parse(common));
			};
			const current = () =>
				kind === "supplier"
					? db.supplier.findFirst({ where: { code } })
					: db.logisticsCompany.findFirst({ where: { code } });
			const submitted = await save(author, "First edition");
			expect(submitted).toHaveProperty("reviewPending", true);
			expect(await current()).toBeNull();
			expect((await save(author, "First edition")).id).toBe(submitted.id);
			expect((await list(other, kind)).rows).toHaveLength(0);
			expect((await list(reviewer, kind)).rows[0]?.canDecide).toBe(true);
			await expect(
				decide(other, submitted.id, "approved"),
			).rejects.toMatchObject({ status: 403 });
			await expect(
				decide(author, submitted.id, "approved"),
			).rejects.toMatchObject({ status: 403 });
			await decide(reviewer, submitted.id, "approved");
			await decide(reviewer, submitted.id, "approved");
			const record = await current();
			expect(record?.name).toBe("First edition");
			if (!record) throw new Error("No official record");
			expect(
				await db.accessAudit.count({
					where: {
						actorId: author,
						action: kind + ".create",
						targetId: record.id,
					},
				}),
			).toBe(1);
			const rev = { id: record.id, version: record.version };
			await expect(save(other, "Another author", rev)).rejects.toMatchObject({
				status: 403,
			});
			await expect(save(reviewer, "Reviewer edit", rev)).rejects.toMatchObject({
				status: 403,
			});
			const revision = await save(author, "Second edition", rev);
			expect((await current())?.name).toBe("First edition");
			await expect(
				save(author, "Conflicting edition", rev),
			).rejects.toMatchObject({ status: 409 });
			await decide(reviewer, revision.id, "rejected");
			expect((await current())?.name).toBe("First edition");
			const retry = await save(author, "Third edition", rev);
			await decide(reviewer, retry.id, "approved");
			expect((await current())?.name).toBe("Third edition");
			expect((await current())?.version).toBe(rev.version + 1);
			await expect(save(author, "Stale edition", rev)).rejects.toMatchObject({
				status: 409,
			});
			if (kind === "supplier") {
				const bankInput = supplierBankInput.parse({
					supplierId: rev.id,
					bankName: "Test bank",
					number: "987654321000",
				});
				await expect(
					suppliers.saveBank(other, bankInput),
				).rejects.toMatchObject({ status: 403 });
				const bank = await suppliers.saveBank(author, bankInput);
				expect(
					await db.supplierBankAccount.count({ where: { supplierId: rev.id } }),
				).toBe(0);
				const backlog = await list(reviewer, kind);
				expect(JSON.stringify(backlog)).not.toContain("987654321000");
				expect(
					backlog.rows[0]?.details.find((d) => d.key === "number")?.after,
				).toBe("••••1000");
				await decide(reviewer, bank.id, "approved");
				expect(
					await db.supplierBankAccount.count({ where: { supplierId: rev.id } }),
				).toBe(1);
			}
		},
	);
}

test("authenticated tRPC sends the application to the reviewer and publishes their decision", async () => {
	const password = randomUUID(),
		hashed = await hashPassword(password);
	const ids = [author, reviewer, other, delegate];
	await db.user.updateMany({
		where: { id: { in: ids } },
		data: { emailVerified: true },
	});
	await db.account.createMany({
		data: ids.map((userId) => ({
			id: userId,
			accountId: userId,
			userId,
			providerId: "credential",
			password: hashed,
		})),
	});
	const module = await Test.createTestingModule({
		imports: [
			BetterAuthModule.forRoot({ auth }),
			TRPCModule.forRoot({
				basePath: "/api/trpc",
				context: TrpcContext,
				globalMiddlewares: [DomainErrorMiddleware],
			}),
		],
		providers: [
			AccessRouter,
			AccessAccountsService,
			CustomerFieldAccessService,
			PartnerReviewsRouter,
			SuppliersRouter,
			PartnerReviewsService,
			SuppliersService,
			LogisticsService,
			TrpcContext,
			AccessService,
			AuthMiddleware,
			DomainErrorMiddleware,
			{ provide: DATABASE, useValue: data },
		],
	}).compile();
	const app = module.createNestApplication(new ExpressAdapter(), {
		logger: false,
		bodyParser: false,
	});
	try {
		await app.listen(0, "127.0.0.1");
		const base = await app.getUrl();
		const login = async (user: string) => {
			const res = await fetch(base + "/api/auth/sign-in/email", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: auth.options.baseURL ?? "http://localhost:3001",
				},
				body: JSON.stringify({ email: user + "@example.test", password }),
			});
			expect(res.status).toBe(200);
			return res.headers
				.getSetCookie()
				.map((header) => header.split(";")[0])
				.join("; ");
		};
		const submit = async (cookie: string, route: string, body: unknown) =>
			fetch(base + "/api/trpc/" + route, {
				method: "POST",
				headers: { cookie, "content-type": "application/json" },
				body: JSON.stringify(body),
			});
		const query = (cookie: string) =>
			fetch(
				base +
					"/api/trpc/partnerReviews.list?input=" +
					encodeURIComponent(JSON.stringify({ kind: "supplier" })),
				{ headers: { cookie } },
			);
		const writer = await login(author);

		const admin = await login(other);
		const delegated = await login(delegate);
		expect((await query("")).status).toBe(401);
		const code = prefix + "-http";
		const send = await submit(writer, "suppliers.save", {
			code,
			name: "HTTP example",
			status: "lead",
		});
		expect(send.status).toBe(200);
		const { id, reviewPending } = z
			.object({
				result: z.object({
					data: z.object({ id: z.string(), reviewPending: z.boolean() }),
				}),
			})
			.parse(await send.json()).result.data;
		expect(reviewPending).toBe(true);
		const pending = await query(writer);
		expect(pending.status).toBe(200);
		const { rows } = z
			.object({
				result: z.object({
					data: z.object({
						rows: z.array(z.object({ id: z.string(), canDecide: z.boolean() })),
					}),
				}),
			})
			.parse(await pending.json()).result.data;
		expect(rows[0]).toMatchObject({ id, canDecide: false });
		expect(await db.supplier.count({ where: { code } })).toBe(0);
		expect(
			(
				await submit(admin, "partnerReviews.decide", {
					id,
					decision: "approved",
				})
			).status,
		).toBe(403);
		const roleInput = {
			name: prefix + "-delegated",
			version: 0,
			grants: ["read", "approve"].map((action) => ({
				resource: "supplier",
				action,
				scope: "all",
			})),
		};
		expect((await submit(delegated, "access.saveRole", roleInput)).status).toBe(
			403,
		);
		const saved = await submit(admin, "access.saveRole", roleInput);
		expect(saved.status).toBe(200);
		const { id: roleId } = z
			.object({ result: z.object({ data: z.object({ id: z.string() }) }) })
			.parse(await saved.json()).result.data;
		const assign = (roleIds: string[], version: number) =>
			submit(admin, "access.assign", {
				userId: delegate,
				roleIds,
				teamIds: [],
				version,
			});
		expect((await assign([roleId], 0)).status).toBe(200);
		expect((await list(delegate, "supplier")).reviewer).toBe(true);
		expect((await list(delegate, "logistics")).reviewer).toBe(false);
		const freight = await logistics.save(
			author,
			logisticsSaveInput.parse({
				code: prefix + "-freight-test",
				name: "Delegated review",
			}),
		);
		expect(
			(
				await submit(delegated, "partnerReviews.decide", {
					id: freight.id,
					decision: "approved",
				})
			).status,
		).toBe(403);
		expect((await assign([], 1)).status).toBe(200);
		expect(
			(
				await submit(delegated, "partnerReviews.decide", {
					id,
					decision: "approved",
				})
			).status,
		).toBe(403);
		expect((await assign([roleId], 2)).status).toBe(200);
		const writerAccess = await db.accessMember.findUniqueOrThrow({
			where: { userId: author },
		});
		expect(
			(
				await submit(admin, "access.assign", {
					userId: author,
					roleIds: [...writerAccess.roleIds, roleId],
					teamIds: [],
					version: writerAccess.version,
				})
			).status,
		).toBe(200);
		expect(
			(
				await submit(writer, "partnerReviews.decide", {
					id,
					decision: "approved",
				})
			).status,
		).toBe(403);
		expect(
			(
				await submit(delegated, "partnerReviews.decide", {
					id,
					decision: "approved",
				})
			).status,
		).toBe(200);
		await expect(decide(reviewer, id, "rejected")).rejects.toMatchObject({
			status: 409,
		});
		await decide(reviewer, freight.id, "approved");
		expect(await db.supplier.count({ where: { code } })).toBe(1);
	} finally {
		await app.close();
	}
});
