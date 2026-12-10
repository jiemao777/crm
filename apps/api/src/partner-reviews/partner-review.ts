import type { Prisma } from "@crm/db";
import {
	type AccessGrant,
	type AccessResource,
	grantScopes,
} from "@crm/db/access-policy";
import {
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { maskBankNumber } from "../deals/order-fund-account";
import { bindReviewAttachment } from "./partner-attachment";
import { partnerPolicy } from "./partner-policy";

type Tx = Prisma.TransactionClient;
export type PartnerKind = "supplier" | "logistics";
export type PartnerOperation =
	| "supplier.save"
	| "supplier.remove"
	| "contact.save"
	| "contact.remove"
	| "bank.save"
	| "bank.remove"
	| "quote.add"
	| "logistics.save"
	| "logistics.remove"
	| "logistics.bank.save"
	| "logistics.bank.remove";
type Fields = Record<string, string | number | boolean | null | undefined>;
const resources: Record<PartnerOperation, AccessResource> = {
	"supplier.save": "supplier",
	"supplier.remove": "supplier",
	"contact.save": "supplier_contact",
	"contact.remove": "supplier_contact",
	"bank.save": "supplier_bank_account",
	"bank.remove": "supplier_bank_account",
	"quote.add": "supplier_quote",
	"logistics.bank.save": "logistics",
	"logistics.bank.remove": "logistics",
	"logistics.save": "logistics",
	"logistics.remove": "logistics",
};

export function canReviewPartner(
	grants: AccessGrant[],
	kind: PartnerKind,
	designated: boolean,
) {
	return (
		grantScopes(grants, kind, "read").includes("all") &&
		(designated || grantScopes(grants, kind, "approve").includes("all"))
	);
}

export function isPartnerOperation(value: string): value is PartnerOperation {
	return Object.hasOwn(resources, value);
}

async function recordedBy(
	db: Tx,
	kind: PartnerKind,
	id: string,
	userId: string,
) {
	const creators = await db.accessAudit.findMany({
		where: { targetId: id, action: `${kind}.create` },
		select: { actorId: true },
		distinct: ["actorId"],
		take: 2,
	});
	return creators.length === 1 && creators[0]?.actorId === userId;
}

type PartnerIdentity = {
	id: string;
	createdById: string | null;
	legacySource: string | null;
};

async function ownsPartner(
	db: Tx,
	kind: PartnerKind,
	parent: PartnerIdentity,
	actor: string,
) {
	if (parent.createdById !== null) return parent.createdById === actor;
	return !parent.legacySource && recordedBy(db, kind, parent.id, actor);
}

export async function canEditPartner(
	db: Tx,
	kind: PartnerKind,
	parent: PartnerIdentity,
	userId: string,
	policy: Awaited<ReturnType<typeof partnerPolicy>>,
) {
	if (parent.legacySource && (kind !== "supplier" || !policy)) return false;
	return ownsPartner(db, kind, parent, userId);
}

export function isBankOperation(operation: string) {
	return [
		"bank.save",
		"bank.remove",
		"logistics.bank.save",
		"logistics.bank.remove",
	].includes(operation);
}

export async function validatePartnerChange(
	db: Tx,
	actor: string,
	operation: PartnerOperation,
	input: Fields,
	reviewed = true,
) {
	const kind: PartnerKind = operation.startsWith("logistics.")
		? "logistics"
		: "supplier";
	const profile =
		operation === kind + ".save" || operation === kind + ".remove";
	const id = typeof input.id === "string" ? input.id : undefined;
	const parentId = profile
		? id
		: String(kind === "supplier" ? input.supplierId : input.logisticsCompanyId);
	const bank = isBankOperation(operation);
	const action = operation.endsWith(".remove")
		? "delete"
		: id
			? "update"
			: "create";
	const resource = bank && reviewed ? kind : resources[operation];
	const requiredAction =
		bank && (reviewed || kind === "logistics") ? "update" : action;
	const { grants } = await AccessService.effective(db, actor);
	if (
		!grantScopes(grants, kind, "read").includes("all") ||
		!grantScopes(grants, resource, requiredAction).includes("all")
	)
		throw new ForbiddenException("没有提交此档案变更的权限");
	if (
		operation === "quote.add" &&
		!grantScopes(grants, "product", "read").includes("all")
	)
		throw new ForbiddenException("没有产品读取权限");
	let label = String(input.name ?? input.code ?? "");
	let previous: Record<string, unknown> = {};
	if (parentId) {
		const parent =
			kind === "supplier"
				? await db.supplier.findUnique({ where: { id: parentId } })
				: await db.logisticsCompany.findFirst({
						where: { id: parentId, deletedAt: null },
					});
		if (!parent) throw new NotFoundException("找不到档案");
		if (
			parent.legacySource &&
			!(
				reviewed &&
				kind === "supplier" &&
				[
					"supplier.save",
					"contact.save",
					"contact.remove",
					"bank.save",
					"bank.remove",
				].includes(operation)
			)
		) {
			throw new ForbiddenException("此历史档案不支持该操作");
		}
		if (!(await ownsPartner(db, kind, parent, actor)))
			throw new ForbiddenException("只有原录入人可以提交档案变更");
		label = parent.name;
		if (profile) previous = parent;
		if (profile && parent.version !== input.version)
			throw new ConflictException("档案已更新，请刷新后重新提交");
		if (!profile && id) {
			const where = {
				id,
				supplierId: parentId,
				crmDeletedAt: null,
				...(!parent.legacySource && { legacySource: null }),
			};
			const child =
				kind === "logistics"
					? await db.logisticsBankAccount.findFirst({
							where: { id, logisticsCompanyId: parentId, legacySourceId: null },
						})
					: operation.startsWith("contact.")
						? await db.supplierContact.findFirst({ where })
						: await db.supplierBankAccount.findFirst({ where });
			if (!child || child.version !== input.version)
				throw new ConflictException("档案明细已更新，请刷新后重新提交");
			previous =
				"accountNo" in child ? { ...child, number: child.accountNo } : child;
			label += ` · ${"bankName" in child ? child.bankName : child.name}`;
		}
	}
	const show = (key: string, value: unknown) =>
		value == null || value === ""
			? ""
			: key === "number"
				? maskBankNumber(String(value))
				: String(value);
	const diffInput: Fields = { ...input };
	const beforeNumber =
		bank && typeof previous.number === "string" ? previous.number : undefined;
	if (bank)
		diffInput.number = operation.endsWith(".remove")
			? ""
			: input.number || beforeNumber;
	if (operation === "logistics.save" && parentId) {
		for (const field of [
			"shortName",
			"englishName",
			"kind",
			"contactPerson",
			"phone",
			"fax",
			"email",
			"address",
			"website",
			"countryCode",
			"province",
			"city",
			"postcode",
			"taxNumber",
			"advantages",
			"settlementCurrency",
			"notes",
		])
			diffInput[field] ??= null;
	}
	const changes = Object.entries(diffInput).flatMap(([key, value]) => {
		if (
			[
				"id",
				"supplierId",
				"logisticsCompanyId",
				"version",
				"attachmentId",
				"requestId",
				"code",
			].includes(key) ||
			value === undefined ||
			(!bank && id && key === "number" && !value)
		)
			return [];
		const before = show(key, previous[key]),
			after = show(key, value);
		return before === after && key !== "number" ? [] : [{ key, before, after }];
	});
	return {
		beforeNumber,
		kind,
		label,
		recordKey: parentId
			? `id:${parentId}`
			: typeof input.requestId === "string"
				? `request:${actor}:${input.requestId}`
				: `name:${label.normalize("NFKC").trim().toUpperCase()}`,
		changes,
	};
}

export async function proposePartnerChange(
	db: Tx,
	actor: string,
	operation: PartnerOperation,
	input: Fields,
) {
	const policy = await partnerPolicy(db);
	if (!policy) {
		if (
			operation !== "quote.add" &&
			(input.id || input.supplierId || input.logisticsCompanyId)
		)
			await validatePartnerChange(db, actor, operation, input, false);
		return null;
	}
	if (
		actor === policy.reviewerId &&
		(operation === "quote.add" ||
			(!input.id && !input.supplierId && !input.logisticsCompanyId))
	)
		throw new ForbiddenException("此档案由您审核，请由其他录入人提交");
	const { beforeNumber, ...header } = await validatePartnerChange(
		db,
		actor,
		operation,
		input,
	);
	const privateInput: Fields = { ...input, beforeNumber };
	const payload = Object.fromEntries(
		Object.entries(privateInput).filter(
			(entry): entry is [string, string | number | boolean | null] =>
				entry[1] !== undefined,
		),
	);
	const where = {
		kind: header.kind,
		recordKey: header.recordKey,
		status: "pending",
	};
	const [row] = await db.partnerReview.createManyAndReturn({
		data: {
			...header,
			operation,
			payload,
			applicantId: actor,
			...(typeof input.requestId === "string" && { id: input.requestId }),
		},
		skipDuplicates: true,
		select: { id: true },
	});
	if (!row) {
		const previous = await db.partnerReview.findFirst({
			where: {
				...where,
				applicantId: actor,
				operation,
				payload: { equals: payload },
			},
			select: { id: true },
		});
		if (previous)
			return { ...previous, version: 1, reviewPending: true as const };
		throw new ConflictException("该申请已处理或档案已有待审核变更");
	}
	if (typeof input.attachmentId === "string")
		await bindReviewAttachment(
			db,
			actor,
			header.kind,
			input.attachmentId,
			row.id,
		);
	return { id: row.id, version: 1, reviewPending: true as const };
}
