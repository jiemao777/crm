import { type Db, db, type Prisma } from "@crm/db";
import {
	assertStoredCustomerDuplicateAllowed,
	CustomerDuplicateRejectedError,
	CustomerDuplicateScopeError,
	readCustomerDuplicateScope,
} from "@crm/db/customer-duplicate-check";
import { companyFieldsAllowed } from "@crm/db/customer-field-permission";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import { assertAgentWrite, sessionUserId } from "./access";

export const COMPANY_PROFILE_LABELS = {
	address: "详细地址",
	city: "城市",
	stateCode: "州/省",
	phone: "电话",
} as const;

export type CompanyProfileField = keyof typeof COMPANY_PROFILE_LABELS;

export const COMPANY_PROFILE_FIELDS = Object.keys(
	COMPANY_PROFILE_LABELS,
) as CompanyProfileField[];

const PROFILE_SELECT = {
	address: true,
	city: true,
	stateCode: true,
	phone: true,
} as const;

export type CompanyProfileChange = {
	field: CompanyProfileField;
	value: string;
	currentValue?: string;
};

type Session = Parameters<typeof assertAgentWrite>[0];

export function companyProfilePrompt(input: {
	changes: readonly CompanyProfileChange[];
	evidence: readonly string[];
}) {
	const changes = input.changes.map(({ field, value, currentValue }) =>
		currentValue
			? `${COMPANY_PROFILE_LABELS[field]}「${currentValue}」改为「${value}」`
			: `${COMPANY_PROFILE_LABELS[field]}填写「${value}」`,
	);
	return `确认更新公司资料？${changes.join("；")}。依据：${input.evidence.join("；")}`;
}

export async function readCompanyProfile(companyId: string, userId: string) {
	const [company, readable] = await Promise.all([
		db.company.findUnique({
			where: { id: companyId },
			select: PROFILE_SELECT,
		}),
		companyFieldsAllowed(db, userId, COMPANY_PROFILE_FIELDS, ["read"]),
	]);
	if (!company) return null;
	return Object.fromEntries(
		COMPANY_PROFILE_FIELDS.filter((field) => readable.has(field)).map(
			(field) => [field, company[field]],
		),
	);
}

export async function updateCompanyProfile(
	session: Session,
	input: {
		companyId: string;
		changes: readonly CompanyProfileChange[];
		evidence: readonly string[];
	},
) {
	const userId = sessionUserId(session);
	if (!userId) return refused("只有登录的同事可以更新公司资料。");

	for (let attempt = 0; ; attempt++) {
		try {
			return await db.$transaction((tx) => write(tx, session, userId, input), {
				isolationLevel: "Serializable",
			});
		} catch (error) {
			if (attempt < 2 && isTransactionWriteConflict(error)) continue;
			if (
				error instanceof CustomerDuplicateRejectedError ||
				error instanceof CustomerDuplicateScopeError
			)
				return refused(error.message);
			throw error;
		}
	}
}

async function write(
	tx: Prisma.TransactionClient,
	session: Session,
	userId: string,
	{ companyId, changes, evidence }: Parameters<typeof updateCompanyProfile>[1],
) {
	await readCustomerDuplicateScope(tx);
	await assertAgentWrite(session, { companyId }, tx);
	const fields = changes.map((change) => change.field);
	if (new Set(fields).size !== fields.length)
		return refused("同一个字段不能重复填写。");
	const allowed = await companyFieldsAllowed(tx as Db, userId, fields, [
		"read",
		"update",
	]);
	const denied = fields.filter((field) => !allowed.has(field));
	if (denied.length)
		return refused(`当前账号没有修改${labels(denied)}的权限。`);

	const before = await tx.company.findUnique({
		where: { id: companyId, poolState: "PRIVATE" },
		select: PROFILE_SELECT,
	});
	if (!before) return refused("客户不存在或已移入公海。");

	const next = changes
		.map((change) => ({ ...change, value: change.value.trim() }))
		.filter((change) => change.value !== present(before[change.field]));
	if (!next.length)
		return refused("这些资料已经在记录里，没有需要更新的内容。");
	const conflicts = next.filter(
		(change) =>
			present(before[change.field]) !== (change.currentValue?.trim() ?? ""),
	);
	if (conflicts.length)
		return {
			...refused(
				`${labels(conflicts.map((change) => change.field))}已有内容，与提交的现有值不一致。`,
			),
			current: Object.fromEntries(
				conflicts.map(({ field }) => [field, before[field]]),
			),
		};

	const data = Object.fromEntries(
		next.map((change) => [change.field, change.value]),
	);
	await tx.company.update({
		where: { id: companyId, poolState: "PRIVATE" },
		data,
	});
	const history = next.flatMap(({ field, value }) =>
		field === "stateCode"
			? []
			: [{ field, before: before[field], after: value }],
	);
	if (history.length) {
		const actor = await tx.user.findUnique({
			where: { id: userId },
			select: { name: true },
		});
		await tx.customerHistoryEvent.create({
			data: {
				companyId,
				actorId: userId,
				actorName: actor?.name ?? null,
				kind: "COMPANY_EDIT",
				changes: history,
			},
		});
	}
	await tx.accessAudit.create({
		data: {
			actorId: userId,
			action: "company.assistant_update",
			targetId: companyId,
			before: Object.fromEntries(
				next.map(({ field }) => [field, before[field]]),
			),
			after: { ...data, evidence: [...evidence] },
		},
	});
	const duplicateFields = next.flatMap(({ field }) =>
		field === "address" || field === "phone" ? [field] : [],
	);
	if (duplicateFields.length)
		await assertStoredCustomerDuplicateAllowed(
			tx,
			companyId,
			undefined,
			duplicateFields,
		);
	return { written: true as const, updated: data };
}

function present(value: string | null) {
	return value?.trim() ?? "";
}

function labels(fields: readonly CompanyProfileField[]) {
	return fields.map((field) => COMPANY_PROFILE_LABELS[field]).join("、");
}

function refused(reason: string) {
	return { written: false as const, reason };
}
