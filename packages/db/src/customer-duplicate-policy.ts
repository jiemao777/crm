import { z } from "zod";

export const customerDuplicateFields = [
	"customerNumber",
	"name",
	"shortName",
	"website",
	"fax",
	"email",
	"phone",
	"address",
	"contactPhone",
] as const;
export const leadDuplicateFields = [
	"name",
	"website",
	"phone",
	"email",
	"contactPhone",
	"socialPlatform",
] as const;
export const customerDuplicateMode = z.enum(["WARN", "BLOCK", "IGNORE"]);
export const customerDuplicateEmailMode = z.enum(["FULL", "SUFFIX"]);
const customerRules = z
	.object({
		customerNumber: customerDuplicateMode,
		name: customerDuplicateMode,
		shortName: customerDuplicateMode,
		website: customerDuplicateMode,
		fax: customerDuplicateMode,
		email: customerDuplicateMode,
		phone: customerDuplicateMode,
		address: customerDuplicateMode,
		contactPhone: customerDuplicateMode,
	})
	.strict();
const leadRules = z
	.object({
		name: customerDuplicateMode,
		website: customerDuplicateMode,
		phone: customerDuplicateMode,
		email: customerDuplicateMode,
		contactPhone: customerDuplicateMode,
		socialPlatform: customerDuplicateMode,
	})
	.strict();
export const customerDuplicatePolicy = z.discriminatedUnion("scenario", [
	z
		.object({
			scenario: z.literal("CUSTOMER"),
			rules: customerRules,
			emailMode: customerDuplicateEmailMode,
			version: z.number().int().nonnegative(),
		})
		.strict(),
	z
		.object({
			scenario: z.literal("LEAD"),
			rules: leadRules,
			emailMode: customerDuplicateEmailMode,
			version: z.number().int().nonnegative(),
		})
		.strict(),
]);
export type CustomerDuplicatePolicy = z.infer<typeof customerDuplicatePolicy>;
export type CustomerDuplicateField =
	| (typeof customerDuplicateFields)[number]
	| (typeof leadDuplicateFields)[number];
export type CustomerDuplicateValues = Partial<
	Record<CustomerDuplicateField, readonly (string | null | undefined)[]>
>;
const duplicateValues = z.array(z.string().max(10_000).nullish()).optional();
export const customerDuplicateValuesInput = z
	.object({
		customerNumber: duplicateValues,
		name: duplicateValues,
		shortName: duplicateValues,
		website: duplicateValues,
		fax: duplicateValues,
		email: duplicateValues,
		phone: duplicateValues,
		address: duplicateValues,
		contactPhone: duplicateValues,
		socialPlatform: duplicateValues,
	})
	.strict();
export const customerDuplicateConfirmation = z
	.object({
		version: z.number().int().nonnegative(),
		fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
	})
	.strict();

const duplicateField = z.enum([...customerDuplicateFields, "socialPlatform"]);
export const customerDuplicateRejection = z.discriminatedUnion("status", [
	z
		.object({
			status: z.literal("BLOCKED"),
			blocked: z.array(duplicateField).min(1).max(10),
			warnings: z.array(duplicateField).max(10),
			confirmation: z.null(),
		})
		.strict(),
	z
		.object({
			status: z.literal("CONFIRMATION_REQUIRED"),
			blocked: z.array(duplicateField).max(0),
			warnings: z.array(duplicateField).min(1).max(10),
			confirmation: customerDuplicateConfirmation,
		})
		.strict(),
]);
export type CustomerDuplicateRejection = z.infer<
	typeof customerDuplicateRejection
>;

export function defaultCustomerDuplicatePolicy(
	scenario: CustomerDuplicatePolicy["scenario"],
): CustomerDuplicatePolicy {
	return customerDuplicatePolicy.parse(
		scenario === "CUSTOMER"
			? {
					scenario,
					version: 0,
					emailMode: "FULL",
					rules: {
						customerNumber: "BLOCK",
						name: "BLOCK",
						shortName: "IGNORE",
						website: "BLOCK",
						fax: "IGNORE",
						email: "BLOCK",
						phone: "BLOCK",
						address: "IGNORE",
						contactPhone: "BLOCK",
					},
				}
			: {
					scenario,
					version: 0,
					emailMode: "FULL",
					rules: {
						name: "BLOCK",
						website: "BLOCK",
						phone: "BLOCK",
						email: "BLOCK",
						contactPhone: "BLOCK",
						socialPlatform: "BLOCK",
					},
				},
	);
}

export function normalizedCustomerDuplicateValues(
	rawPolicy: CustomerDuplicatePolicy,
	values: CustomerDuplicateValues,
) {
	const policy = customerDuplicatePolicy.parse(rawPolicy);
	const parsedValues = customerDuplicateValuesInput.parse(values);
	return Object.entries(policy.rules)
		.flatMap(([key, mode]) => {
			const field = key as CustomerDuplicateField;
			if (mode === "IGNORE") return [];
			const normalized = (parsedValues[field] ?? []).flatMap((value) => {
				const text = value?.trim().toLowerCase();
				if (!text) return [];
				if (field !== "email" || policy.emailMode === "FULL") return [text];
				const suffix = text.match(/@[^@\s]+$/)?.[0];
				if (!suffix) throw new Error("查重邮箱格式无效");
				return [suffix];
			});
			const unique = [...new Set(normalized)].sort();
			return unique.length ? [{ field, mode, values: unique }] : [];
		})
		.sort((a, b) => a.field.localeCompare(b.field));
}
