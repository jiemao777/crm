import { createHash } from "node:crypto";
import type { z } from "zod";
import {
	type CustomerDuplicateField,
	type CustomerDuplicatePolicy,
	type CustomerDuplicateValues,
	customerDuplicateConfirmation,
	customerDuplicatePolicy,
	customerDuplicateValuesInput,
	defaultCustomerDuplicatePolicy,
	normalizedCustomerDuplicateValues,
} from "./customer-duplicate-policy";
import {
	assertStoredCustomerPoolOwnership,
	type CustomerDuplicateScope,
	readCustomerDuplicateScope,
	resolveCustomerDuplicateScope,
} from "./customer-duplicate-scope";
import { Prisma } from "./generated/prisma/client";

export {
	assertStoredCustomerPoolOwnership,
	CustomerDuplicateScopeError,
	customerAutomaticMatchingScope,
	readCustomerDuplicateScope,
	recordManualCustomerPoolSelection,
	resolveAutomaticCustomerPoolAssignment,
	resolveAutomaticCustomerPoolGroup,
	resolveNewCustomerPoolGroup,
} from "./customer-duplicate-scope";

const companyFields = {
	customerNumber: "customerNumber",
	name: "name",
	shortName: "shortName",
	website: "website",
	fax: "fax",
	email: "email",
	phone: "phone",
	address: "address",
} as const;

export async function assertStoredContactDuplicateAllowed(
	tx: Prisma.TransactionClient,
	id: string,
	confirmation?: z.input<typeof customerDuplicateConfirmation>,
	fields: readonly Extract<
		CustomerDuplicateField,
		"email" | "contactPhone" | "socialPlatform"
	>[] = ["email", "contactPhone", "socialPlatform"],
) {
	await readCustomerDuplicateScope(tx);
	const contact = await tx.contact.findUniqueOrThrow({
		where: { id },
		select: {
			email: true,
			phone: true,
			facebookUrl: true,
			linkedinUrl: true,
			twitterUrl: true,
			companyId: true,
			company: { select: { customerType: true } },
		},
	});
	if (!contact.companyId || !contact.company) return;
	await assertStoredCustomerPoolOwnership(tx, contact.companyId);
	const values = {
		email: [contact.email],
		contactPhone: [contact.phone],
		socialPlatform: [
			contact.facebookUrl,
			contact.linkedinUrl,
			contact.twitterUrl,
		],
	};
	return assertCustomerDuplicateAllowed(tx, {
		scenario: contact.company.customerType === "LEAD" ? "LEAD" : "CUSTOMER",
		values: Object.fromEntries(fields.map((field) => [field, values[field]])),
		excludeCompanyId: contact.companyId,
		confirmation,
	});
}

export async function readCustomerDuplicatePolicy(
	tx: Prisma.TransactionClient,
	scenario: CustomerDuplicatePolicy["scenario"],
) {
	if (scenario !== "CUSTOMER" && scenario !== "LEAD")
		throw Error("查重场景无效");
	await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext(${`customer-duplicate-policy:${scenario}`}))`;
	const [row] = await tx.$queryRaw<
		Array<{
			scenario: string;
			rules: unknown;
			emailMode: string;
			version: number;
		}>
	>`SELECT scenario,rules,"emailMode",version FROM "customerDuplicateSettings" WHERE scenario=${scenario} FOR SHARE`;
	return row
		? customerDuplicatePolicy.parse(row)
		: defaultCustomerDuplicatePolicy(scenario);
}

export function customerDuplicateDecision(
	policy: CustomerDuplicatePolicy,
	values: CustomerDuplicateValues,
	matched: readonly CustomerDuplicateField[],
	confirmation?: z.input<typeof customerDuplicateConfirmation>,
	excludeCompanyId?: string,
	duplicateScope?: CustomerDuplicateScope,
) {
	const normalized = normalizedCustomerDuplicateValues(policy, values);
	const matches = new Set(matched);
	const blocked = normalized
		.filter((row) => row.mode === "BLOCK" && matches.has(row.field))
		.map((row) => row.field);
	const warnings = normalized
		.filter((row) => row.mode === "WARN" && matches.has(row.field))
		.map((row) => row.field);
	if (blocked.length)
		return {
			status: "BLOCKED" as const,
			blocked,
			warnings,
			confirmation: null,
		};
	if (!warnings.length)
		return { status: "CLEAR" as const, blocked, warnings, confirmation: null };
	const fingerprint = createHash("sha256")
		.update(
			JSON.stringify({
				scenario: policy.scenario,
				version: policy.version,
				emailMode: policy.emailMode,
				excludeCompanyId: excludeCompanyId ?? null,
				values: normalized,
				warnings,
				...(duplicateScope && duplicateScope.settingsVersion > 0
					? { duplicateScope }
					: {}),
			}),
		)
		.digest("hex");
	const parsed = customerDuplicateConfirmation.safeParse(confirmation);
	const confirmed =
		parsed.success &&
		parsed.data.version === policy.version &&
		parsed.data.fingerprint === fingerprint;
	return {
		status: confirmed
			? ("CONFIRMED" as const)
			: ("CONFIRMATION_REQUIRED" as const),
		blocked,
		warnings,
		confirmation: { version: policy.version, fingerprint },
	};
}

export async function checkCustomerDuplicates(
	tx: Prisma.TransactionClient,
	input: {
		scenario: CustomerDuplicatePolicy["scenario"];
		values: CustomerDuplicateValues;
		excludeCompanyId?: string;
		confirmation?: z.input<typeof customerDuplicateConfirmation>;
		creating?: boolean;
		poolGroupId?: string | null;
	},
) {
	const values = customerDuplicateValuesInput.parse(input.values);
	if (
		input.excludeCompanyId !== undefined &&
		(!input.excludeCompanyId.trim() || input.excludeCompanyId.length > 100)
	)
		throw Error("查重客户标识无效");
	const duplicateScope = await resolveCustomerDuplicateScope(tx, {
		companyId: input.excludeCompanyId,
		poolGroupId: input.poolGroupId,
	});
	const policy = await readCustomerDuplicatePolicy(tx, input.scenario);
	const normalized = normalizedCustomerDuplicateValues(policy, values);
	const locks = new Set<string>();
	for (const [field, entries] of Object.entries(values))
		for (const raw of entries ?? []) {
			const value = raw?.trim().toLowerCase();
			if (!value) continue;
			locks.add(`customer-duplicate-value:${field}:${value}`);
			if (field === "email") {
				const suffix = value.match(/@[^@\s]+$/)?.[0];
				if (suffix) locks.add(`customer-duplicate-value:email:${suffix}`);
			}
		}
	if (locks.size)
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(130417351,bucket) FROM (SELECT DISTINCT (hashtextextended(key,0) & 1023)::int AS bucket FROM unnest(${[...locks]}::text[]) keys(key) ORDER BY bucket) ordered_buckets`;
	const active = Prisma.sql`c."customerType" <> 'LEAD' AND (${input.excludeCompanyId ?? null}::text IS NULL OR c.id <> ${input.excludeCompanyId ?? null}) AND NOT EXISTS (SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId"=c.id) ${duplicateScope.scope === "POOL_GROUP" ? Prisma.sql`AND c."poolGroupId" = ${duplicateScope.poolGroupId}` : Prisma.empty}`;
	const queries = normalized.map((row) => {
		const expression = (column: Prisma.Sql) =>
			row.field === "email" && policy.emailMode === "SUFFIX"
				? Prisma.sql`substring(lower(btrim(${column})) FROM '@[^@[:space:]]+$')`
				: Prisma.sql`lower(btrim(${column}))`;
		const candidates: Prisma.Sql[] = [];
		if (row.field in companyFields) {
			const column = companyFields[row.field as keyof typeof companyFields];
			candidates.push(
				Prisma.sql`SELECT c.${Prisma.raw(`"${column}"`)} AS value FROM company c WHERE ${active}`,
			);
		}
		if (row.field === "website")
			candidates.push(
				Prisma.sql`SELECT c.domain AS value FROM company c WHERE ${active}`,
			);
		if (row.field === "email" || row.field === "contactPhone") {
			const column = row.field === "email" ? "email" : "phone";
			candidates.push(
				Prisma.sql`SELECT k.${Prisma.raw(`"${column}"`)} AS value FROM contact k JOIN company c ON c.id=k."companyId" WHERE ${active}`,
			);
		}
		if (row.field === "socialPlatform") {
			for (const column of ["linkedinUrl", "twitterUrl"])
				candidates.push(
					Prisma.sql`SELECT c.${Prisma.raw(`"${column}"`)} AS value FROM company c WHERE ${active}`,
				);
			for (const column of ["linkedinUrl", "twitterUrl", "facebookUrl"])
				candidates.push(
					Prisma.sql`SELECT k.${Prisma.raw(`"${column}"`)} AS value FROM contact k JOIN company c ON c.id=k."companyId" WHERE ${active}`,
				);
		}
		return Prisma.sql`SELECT ${row.field}::text AS field,EXISTS (SELECT 1 FROM (${Prisma.join(candidates, " UNION ALL ")}) candidates WHERE ${expression(Prisma.sql`value`)} = ANY(${row.values}::text[])) AS matched`;
	});
	const matched = queries.length
		? await tx.$queryRaw<Array<{ field: CustomerDuplicateField }>>(
				Prisma.sql`SELECT field FROM (${Prisma.join(queries, " UNION ALL ")}) results WHERE matched`,
			)
		: [];
	return customerDuplicateDecision(
		policy,
		input.values,
		matched.map((row) => row.field),
		input.confirmation,
		input.creating ? undefined : input.excludeCompanyId,
		duplicateScope,
	);
}

export class CustomerDuplicateRejectedError extends Error {
	constructor(
		readonly decision: Awaited<ReturnType<typeof checkCustomerDuplicates>>,
	) {
		super(
			decision.status === "BLOCKED"
				? "存在重复客户信息，当前判重设置不允许保存"
				: "存在重复客户信息，请确认后保存",
		);
		this.name = "CustomerDuplicateRejectedError";
	}
}

export async function assertCustomerDuplicateAllowed(
	tx: Prisma.TransactionClient,
	input: Parameters<typeof checkCustomerDuplicates>[1],
) {
	const decision = await checkCustomerDuplicates(tx, input);
	if (
		decision.status === "BLOCKED" ||
		decision.status === "CONFIRMATION_REQUIRED"
	)
		throw new CustomerDuplicateRejectedError(decision);
	return decision;
}

export async function assertStoredCustomerDuplicateAllowed(
	tx: Prisma.TransactionClient,
	companyId: string,
	confirmation?: z.input<typeof customerDuplicateConfirmation>,
	fields?: readonly CustomerDuplicateField[],
	creating = false,
) {
	await readCustomerDuplicateScope(tx);
	const [company] = await tx.$queryRaw<
		Array<{
			customerType: string;
			customerNumber: string | null;
			name: string;
			shortName: string | null;
			website: string | null;
			domain: string | null;
			fax: string | null;
			email: string | null;
			phone: string | null;
			address: string | null;
			linkedinUrl: string | null;
			twitterUrl: string | null;
			contactEmails: string[];
			contactPhones: string[];
			contactSocial: string[];
		}>
	>`
		SELECT c."customerType",c."customerNumber",c.name,c."shortName",c.website,c.domain,c.fax,c.email,c.phone,c.address,c."linkedinUrl",c."twitterUrl",
		ARRAY(SELECT k.email FROM contact k WHERE k."companyId"=c.id AND k.email IS NOT NULL) AS "contactEmails",
		ARRAY(SELECT k.phone FROM contact k WHERE k."companyId"=c.id AND k.phone IS NOT NULL) AS "contactPhones",
		ARRAY(SELECT value FROM contact k CROSS JOIN LATERAL (VALUES(k."linkedinUrl"),(k."twitterUrl"),(k."facebookUrl")) urls(value) WHERE k."companyId"=c.id AND value IS NOT NULL) AS "contactSocial"
		FROM company c WHERE c.id=${companyId} FOR UPDATE
	`;
	if (!company) throw Error("需要已授权的客户记录才能执行保存查重");
	await assertStoredCustomerPoolOwnership(tx, companyId);
	const values: CustomerDuplicateValues = {
		customerNumber: [company.customerNumber],
		name: [company.name],
		shortName: [company.shortName],
		website: [company.website, company.domain],
		fax: [company.fax],
		email: [company.email, ...company.contactEmails],
		phone: [company.phone],
		address: [company.address],
		contactPhone: company.contactPhones,
		socialPlatform: [
			company.linkedinUrl,
			company.twitterUrl,
			...company.contactSocial,
		],
	};
	return assertCustomerDuplicateAllowed(tx, {
		scenario: company.customerType === "LEAD" ? "LEAD" : "CUSTOMER",
		values: fields
			? Object.fromEntries(fields.map((field) => [field, values[field]]))
			: values,
		excludeCompanyId: companyId,
		confirmation,
		creating,
	});
}
