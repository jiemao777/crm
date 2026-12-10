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
	| "logistics.remove";
type Fields = Record<string, string | number | boolean | null | undefined>;
const resources: Record<PartnerOperation, AccessResource> = {
	"supplier.save": "supplier",
	"supplier.remove": "supplier",
	"contact.save": "supplier_contact",
	"contact.remove": "supplier_contact",
	"bank.save": "supplier_bank_account",
	"bank.remove": "supplier_bank_account",
	"quote.add": "supplier_quote",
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

export async function canEditPartner(
	db: Tx,
	kind: PartnerKind,
	id: string,
	userId: string,
) {
	const policy = await partnerPolicy(db);
	return (
		!policy ||
		(policy.reviewerId !== userId && (await recordedBy(db, kind, id, userId)))
	);
}

export async function validatePartnerChange(
	db: Tx,
	actor: string,
	operation: PartnerOperation,
	input: Fields,
) {
	const kind: PartnerKind = operation.startsWith("logistics.")
		? "logistics"
		: "supplier";
	const profile = operation.startsWith(`${kind}.`);
	const id = typeof input.id === "string" ? input.id : undefined;
	const parentId = profile ? id : String(input.supplierId);
	const action = operation.endsWith(".remove")
		? "delete"
		: id
			? "update"
			: "create";
	const { grants } = await AccessService.effective(db, actor);
	if (
		!grantScopes(grants, kind, "read").includes("all") ||
		!grantScopes(grants, resources[operation], action).includes("all")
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
		if (parent.legacySource) throw new ForbiddenException("孚盟历史档案为只读");
		if (!(await recordedBy(db, kind, parentId, actor)))
			throw new ForbiddenException("只有原录入人可以提交档案变更");
		label = parent.name;
		if (profile) previous = parent;
		if (profile && parent.version !== input.version)
			throw new ConflictException("档案已更新，请刷新后重新提交");
		if (!profile && id) {
			const where = { id, supplierId: parentId, legacySource: null };
			const child = operation.startsWith("contact.")
				? await db.supplierContact.findFirst({ where })
				: await db.supplierBankAccount.findFirst({ where });
			if (!child || child.version !== input.version)
				throw new ConflictException("档案明细已更新，请刷新后重新提交");
			previous = child;
			label += ` · ${"bankName" in child ? child.bankName : child.name}`;
		}
	}
	const show = (key: string, value: unknown) =>
		value == null
			? ""
			: key === "number"
				? maskBankNumber(String(value))
				: String(value);
	const diffInput: Fields = { ...input };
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
				"version",
				"attachmentId",
				"requestId",
				"code",
			].includes(key) ||
			value === undefined ||
			(id && key === "number" && !value)
		)
			return [];
		const before = show(key, previous[key]),
			after = show(key, value);
		return before === after && key !== "number" ? [] : [{ key, before, after }];
	});
	return {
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
	if (!policy) return null;
	if (actor === policy.reviewerId)
		throw new ForbiddenException("此档案由您审核，请由其他录入人提交");
	const header = await validatePartnerChange(db, actor, operation, input);
	const payload = Object.fromEntries(
		Object.entries(input).filter(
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
