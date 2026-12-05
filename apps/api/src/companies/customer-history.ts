import type { Prisma } from "@crm/db";
import { z } from "zod";

const id = z.string().min(1).max(100);
const value = z.union([z.string(), z.array(z.string())]).nullable();
export const customerHistoryChange = z
	.object({
		field: z.enum([
			"groups",
			"companyTags",
			"mergedCustomer",
			"poolGroup",
			"name",
			"shortName",
			"customerNumber",
			"address",
			"fax",
			"country",
			"city",
			"industry",
			"website",
			"description",
			"language",
			"timezone",
			"stage",
			"businessType",
			"customerType",
			"starRating",
			"leadSource",
			"owner",
			"purchaseIntent",
			"annualPurchaseBand",
			"mainProductCategoryIds",
			"firstName",
			"lastName",
			"nickname",
			"email",
			"phone",
			"title",
			"facebookUrl",
			"linkedinUrl",
			"twitterUrl",
			"githubUrl",
			"gender",
			"notes",
		]),
		before: value,
		after: value,
		beforeProductPaths: z.array(z.string().max(1000)).max(20_000).optional(),
		afterProductPaths: z.array(z.string().max(1000)).max(20_000).optional(),
	})
	.strict();
function productSnapshotsValid(change: z.infer<typeof customerHistoryChange>) {
	return change.field === "mainProductCategoryIds"
		? Array.isArray(change.before) &&
				Array.isArray(change.after) &&
				change.beforeProductPaths?.length === change.before.length &&
				change.afterProductPaths?.length === change.after.length
		: change.beforeProductPaths === undefined &&
				change.afterProductPaths === undefined;
}
export const customerCompanyHistoryChanges = z
	.array(
		customerHistoryChange.extend({
			field: z.enum([
				"groups",
				"companyTags",
				"mergedCustomer",
				"poolGroup",
				"name",
				"shortName",
				"customerNumber",
				"address",
				"fax",
				"country",
				"city",
				"industry",
				"website",
				"description",
				"language",
				"timezone",
				"email",
				"phone",
				"linkedinUrl",
				"stage",
				"businessType",
				"customerType",
				"starRating",
				"leadSource",
				"owner",
				"purchaseIntent",
				"annualPurchaseBand",
				"mainProductCategoryIds",
			]),
		}),
	)
	.min(1)
	.max(50)
	.refine(
		(changes) =>
			new Set(changes.map((change) => change.field)).size === changes.length,
	)
	.refine((changes) => changes.every(productSnapshotsValid));
export const customerContactHistoryChanges = z
	.array(
		customerHistoryChange.extend({
			field: z.enum([
				"firstName",
				"lastName",
				"nickname",
				"email",
				"phone",
				"title",
				"facebookUrl",
				"linkedinUrl",
				"twitterUrl",
				"githubUrl",
				"gender",
				"notes",
			]),
			before: z.null(),
			after: z.string().nullable(),
		}),
	)
	.min(1)
	.max(50)
	.refine(
		(changes) =>
			new Set(changes.map((change) => change.field)).size === changes.length,
	)
	.refine((changes) => changes.every(productSnapshotsValid));
export const customerContactEditHistoryChanges = z
	.array(
		customerHistoryChange.extend({
			field: z.enum([
				"firstName",
				"lastName",
				"nickname",
				"email",
				"phone",
				"title",
				"facebookUrl",
				"linkedinUrl",
				"twitterUrl",
				"githubUrl",
				"gender",
				"notes",
			]),
			before: z.string().nullable(),
			after: z.string().nullable(),
		}),
	)
	.min(1)
	.max(12)
	.refine(
		(changes) =>
			new Set(changes.map((change) => change.field)).size === changes.length,
	)
	.refine((changes) => changes.every(productSnapshotsValid));
const common = {
	companyId: id,
	actorId: id,
	changes: z
		.array(customerHistoryChange)
		.min(1)
		.max(50)
		.refine(
			(changes) =>
				new Set(changes.map((change) => change.field)).size === changes.length,
		),
};
const input = z
	.discriminatedUnion("kind", [
		z
			.object({
				...common,
				kind: z.literal("COMPANY_EDIT"),
				contactId: z.null().optional(),
			})
			.strict(),
		z
			.object({ ...common, kind: z.literal("CONTACT_CREATE"), contactId: id })
			.strict(),
		z
			.object({ ...common, kind: z.literal("CONTACT_EDIT"), contactId: id })
			.strict(),
	])
	.refine((event) =>
		event.changes.every((change) =>
			event.kind === "COMPANY_EDIT"
				? [
						"groups",
						"companyTags",
						"mergedCustomer",
						"poolGroup",
						"name",
						"shortName",
						"customerNumber",
						"address",
						"fax",
						"country",
						"city",
						"industry",
						"website",
						"description",
						"language",
						"timezone",
						"email",
						"phone",
						"linkedinUrl",
						"stage",
						"businessType",
						"customerType",
						"starRating",
						"leadSource",
						"owner",
						"purchaseIntent",
						"annualPurchaseBand",
						"mainProductCategoryIds",
					].includes(change.field)
				: [
						"firstName",
						"lastName",
						"nickname",
						"email",
						"phone",
						"title",
						"facebookUrl",
						"linkedinUrl",
						"twitterUrl",
						"githubUrl",
						"gender",
						"notes",
					].includes(change.field),
		),
	)
	.refine((event) => event.changes.every(productSnapshotsValid))
	.refine(
		(event) =>
			event.kind !== "CONTACT_CREATE" ||
			customerContactHistoryChanges.safeParse(event.changes).success,
	)
	.refine(
		(event) =>
			event.kind !== "CONTACT_EDIT" ||
			customerContactEditHistoryChanges.safeParse(event.changes).success,
	);

export async function appendCustomerHistory(
	tx: Prisma.TransactionClient,
	raw: z.infer<typeof input>,
) {
	const event = input.parse(raw);
	const actor = await tx.user.findUnique({
		where: { id: event.actorId },
		select: { name: true },
	});
	return tx.customerHistoryEvent.create({
		data: {
			...event,
			contactId: event.contactId ?? null,
			actorName: actor?.name ?? null,
		},
		select: { id: true },
	});
}
