import { Prisma } from "@crm/db";
import { type AccessGrant, grantScopes } from "@crm/db/access-policy";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import type { PartnerKind } from "./partner-review";
import type { InitialPartnerFields } from "./partner-create.contracts";
import { archivePartnerAttachment } from "./partner-attachment";

export async function allocatePartnerCode(
	tx: Prisma.TransactionClient,
	kind: PartnerKind,
) {
	const supplier = kind === "supplier";
	const prefix = supplier ? "SUP-" : "WL";
	const ledger = supplier
		? Prisma.sql`SELECT unnest(ARRAY[code, "normalizedCode"]) AS code FROM supplier`
		: Prisma.sql`SELECT unnest(ARRAY[code, "normalizedCode", "legacyNumber"]) AS code FROM "logisticsCompany"`;
	const pattern = supplier ? "^SUP-([0-9]{6})$" : "^WL([0-9]+)$";
	const [next] = await tx.$queryRaw<{ value: string }[]>`
		WITH issued AS (${ledger})
		INSERT INTO "partnerNumber" (kind, value)
		SELECT ${kind}, COALESCE(MAX(substring(code from ${pattern})::numeric),0)+1 FROM issued
		ON CONFLICT (kind) DO UPDATE SET value = GREATEST("partnerNumber".value+1, EXCLUDED.value)
		RETURNING value::text`;
	if (!next || (supplier && next.value.length > 6))
		throw new ConflictException("档案编号已用完");
	return prefix + next.value.padStart(supplier ? 6 : 3, "0");
}

export function canAttachBank(
	grants: AccessGrant[],
	kind: PartnerKind,
	reviewed: boolean,
) {
	return (
		reviewed ||
		(kind === "supplier"
			? grantScopes(grants, "supplier_bank_account", "create")
			: grantScopes(grants, "logistics", "update")
		).includes("all")
	);
}

export async function applyInitialPartnerFields(
	tx: Prisma.TransactionClient,
	actor: string,
	kind: PartnerKind,
	row: { id: string; name: string },
	input: InitialPartnerFields,
	grants: AccessGrant[],
	reviewed: boolean,
) {
	if (input.number && input.bankName) {
		if (!canAttachBank(grants, kind, reviewed))
			throw new ForbiddenException("未启用档案审核，您没有新增收款账号的权限");
		const common = {
			bankName: input.bankName,
			swiftCode: input.swiftCode || null,
			notes: input.bankNotes || null,
			isDefault: true,
		};
		if (kind === "supplier")
			await tx.supplierBankAccount.create({
				data: { ...common, supplierId: row.id, number: input.number },
			});
		else
			await tx.logisticsBankAccount.create({
				data: {
					...common,
					logisticsCompanyId: row.id,
					accountName: row.name,
					accountNo: input.number,
				},
			});
	}
	if (input.attachmentId)
		await archivePartnerAttachment(
			tx,
			actor,
			kind,
			row.id,
			input.attachmentId,
			reviewed,
		);
}
