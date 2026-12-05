import { domainToASCII } from "node:url";
import type { Prisma } from "./generated/prisma/client";

export type CustomerIntakeBlacklistRule = {
	kind: "EMAIL" | "EMAIL_SUFFIX";
	value: string;
};

function hostname(value: string) {
	if (/[\s/@\\:?#%\[\]]/.test(value))
		throw new Error("需要有效的邮箱或邮箱后缀");
	const result = domainToASCII(value.toLowerCase().replace(/\.$/, ""));
	if (
		!result ||
		result.length > 253 ||
		result
			.split(".")
			.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
	) {
		throw new Error("需要有效的邮箱或邮箱后缀");
	}
	return result;
}

function email(value: string) {
	const parts = value.trim().split("@");
	if (
		parts.length !== 2 ||
		!parts[0] ||
		parts[0].length > 64 ||
		/[\s,;<>"\\]/.test(parts[0]) ||
		!parts[1]
	) {
		throw new Error("需要有效的邮箱");
	}
	return `${parts[0].toLowerCase()}@${hostname(parts[1])}`;
}

export function parseCustomerIntakeBlacklistPattern(
	raw: string,
): CustomerIntakeBlacklistRule {
	const value = raw.trim();
	if (!value || value.length > 320 || /[\s,;<>"\\]/.test(value))
		throw new Error("需要有效的邮箱或邮箱后缀");
	if (value.startsWith("@"))
		return { kind: "EMAIL_SUFFIX", value: `@${hostname(value.slice(1))}` };
	if (!value.includes("@"))
		return { kind: "EMAIL_SUFFIX", value: `@${hostname(value)}` };
	return { kind: "EMAIL", value: email(value) };
}

export function customerIntakeBlacklistMatch(
	rawEmail: string | null | undefined,
	rules: readonly CustomerIntakeBlacklistRule[],
) {
	if (!rawEmail?.trim()) return false;
	const address = email(rawEmail);
	return rules.some((rule) =>
		rule.kind === "EMAIL"
			? address === rule.value
			: address.endsWith(rule.value),
	);
}

export class CustomerContactIntakeBlockedError extends Error {
	constructor() {
		super("此邮箱已被设置为建档黑名单，不能创建联系人");
		this.name = "CustomerContactIntakeBlockedError";
	}
}

export async function assertCustomerContactIntakeAllowed(
	db: Pick<Prisma.TransactionClient, "customerIntakeBlacklist">,
	rawEmail: string | null | undefined,
) {
	if (!rawEmail?.trim()) return;
	const address = email(rawEmail);
	const suffix = address.slice(address.lastIndexOf("@"));
	const blocked = await db.customerIntakeBlacklist.findFirst({
		where: {
			OR: [
				{ kind: "EMAIL", value: address },
				{ kind: "EMAIL_SUFFIX", value: suffix },
			],
		},
		select: { id: true },
	});
	if (blocked) throw new CustomerContactIntakeBlockedError();
}
