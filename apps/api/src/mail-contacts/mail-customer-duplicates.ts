import { WORKSPACE_ID } from "@crm/auth";
import { type Db, type Prisma } from "@crm/db";
import {
	customerDuplicatePolicy,
	defaultCustomerDuplicatePolicy,
	normalizedCustomerDuplicateValues,
} from "@crm/db/customer-duplicate-policy";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";

export async function mailDuplicateCompanyIds(
	db: Db,
	companyScope: Prisma.CompanyWhereInput,
	contactScope: Prisma.ContactWhereInput,
	scenario: "CUSTOMER" | "LEAD",
) {
	const [saved, rows, scopeSettings] = await Promise.all([
		db.customerDuplicateSettings.findUnique({ where: { scenario } }),
		db.company.findMany({
			where: { AND: [companyScope, activeCustomerScope()] },
			select: {
				id: true,
				poolGroupId: true,
				customerType: true,
				sourceDuplicateFlag: true,
				customerNumber: true,
				name: true,
				shortName: true,
				website: true,
				domain: true,
				fax: true,
				email: true,
				phone: true,
				address: true,
				linkedinUrl: true,
				twitterUrl: true,
				contacts: {
					where: contactScope,
					select: {
						email: true,
						phone: true,
						linkedinUrl: true,
						twitterUrl: true,
						facebookUrl: true,
					},
				},
			},
		}),
		db.customerPoolOrganizationSettings.findUnique({
			where: { id: WORKSPACE_ID },
			select: { activeDuplicateScope: true },
		}),
	]);
	const policy = saved
		? customerDuplicatePolicy.parse({
				scenario,
				rules: saved.rules,
				emailMode: saved.emailMode,
				version: saved.version,
			})
		: defaultCustomerDuplicatePolicy(scenario);
	const values = rows.map((row) => ({
		row,
		keys: normalizedCustomerDuplicateValues(policy, {
			customerNumber: [row.customerNumber],
			name: [row.name],
			shortName: [row.shortName],
			website: [row.website, row.domain],
			fax: [row.fax],
			email: [
				row.email,
				...row.contacts.map((contact) => contact.email),
			].filter((value) => value && /^[^@\s]+@[^@\s]+$/.test(value.trim())),
			phone: [row.phone],
			address: [row.address],
			contactPhone: row.contacts.map((contact) => contact.phone),
			socialPlatform: [
				row.linkedinUrl,
				row.twitterUrl,
				...row.contacts.flatMap((contact) => [
					contact.linkedinUrl,
					contact.twitterUrl,
					contact.facebookUrl,
				]),
			],
		}).flatMap(({ field, values: normalized }) =>
			normalized.map((value) =>
				JSON.stringify([
					scopeSettings?.activeDuplicateScope === "POOL_GROUP"
						? (row.poolGroupId ?? row.id)
						: "",
					field,
					value,
				]),
			),
		),
	}));
	const buckets = new Map<string, Set<string>>();
	for (const { row, keys } of values) {
		if (row.customerType === "LEAD") continue;
		for (const key of keys) {
			const bucket = buckets.get(key) ?? new Set<string>();
			bucket.add(row.id);
			buckets.set(key, bucket);
		}
	}
	return values.flatMap(({ row, keys }) => {
		if ((row.customerType === "LEAD") !== (scenario === "LEAD")) return [];
		const duplicate =
			row.sourceDuplicateFlag ??
			keys.some((key) => {
				const bucket = buckets.get(key);
				return bucket && (bucket.size > 1 || !bucket.has(row.id));
			});
		return duplicate ? [row.id] : [];
	});
}
