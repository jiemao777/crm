import { Prisma } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import { currentAccess } from "../access/access-context";

type Relation = readonly [table: string, column: string, foreignColumn: string];
const relations: Record<string, Record<string, Relation>> = {
	mailWork: {
		thread: ["emailThread", "threadId", "id"],
	},
	emailThread: {
		company: ["company", "companyId", "id"],
		messages: ["emailMessage", "id", "threadId"],
	},
	emailMessage: {
		thread: ["emailThread", "threadId", "id"],
		syncs: ["emailMessageSync", "id", "messageId"],
		folderCopies: ["emailMessageFolder", "id", "messageId"],
		zohoMailboxFolder: ["zohoMailboxFolder", "zohoMailboxFolderId", "id"],
		personalStates: ["mailPersonalState", "id", "messageId"],
	},
	emailMessageSync: {
		message: ["emailMessage", "messageId", "id"],
		user: ["user", "userId", "id"],
		mailboxAccount: ["mailboxAccount", "mailboxAccountId", "id"],
		folder: ["mailboxAccountFolder", "folderId", "id"],
		labels: ["emailMessageSyncLabel", "id", "syncId"],
	},
	emailMessageFolder: { folder: ["zohoMailboxFolder", "folderId", "id"] },
	emailMessageSyncLabel: { folder: ["mailboxAccountFolder", "folderId", "id"] },
	zohoMailboxFolder: { mailbox: ["zohoMailbox", "mailboxId", "id"] },
	zohoMailbox: {
		account: ["mailboxAccount", "id", "legacyZohoMailboxId"],
		user: ["user", "userId", "id"],
	},
	mailboxAccountFolder: {
		mailboxAccount: ["mailboxAccount", "mailboxAccountId", "id"],
	},
	mailboxAccount: {
		user: ["user", "userId", "id"],
		grants: ["mailboxAccountGrant", "id", "mailboxAccountId"],
	},
	company: {
		resourceShares: ["customerResourceShare", "id", "companyId"],
	},
	customerResourceShare: { recipient: ["user", "recipientId", "id"] },
	user: {
		members: ["member", "id", "userId"],
		mailboxSharesGiven: ["mailboxShare", "id", "ownerId"],
	},
};

function identifier(name: string) {
	return Prisma.raw(`"${name.replaceAll('"', '""')}"`);
}

type MailReadModel = {
	EmailMessage: Prisma.EmailMessageWhereInput;
	MailWork: Prisma.MailWorkWhereInput;
};

export function mailAggregateReadScopes<Model extends keyof MailReadModel>(
	model: Model,
) {
	const access = currentAccess();
	return [access?.scopes[model], access?.readScopes?.[model]].filter(
		(scope) => scope !== undefined,
	) as MailReadModel[Model][];
}

function combine(parts: Prisma.Sql[], operator: "AND" | "OR") {
	if (!parts.length)
		return operator === "AND" ? Prisma.sql`TRUE` : Prisma.sql`FALSE`;
	return Prisma.sql`(${Prisma.join(parts, ` ${operator} `)})`;
}

function scalar(
	column: Prisma.Sql,
	value: unknown,
	enumName?: string,
): Prisma.Sql {
	if (value === null) return Prisma.sql`${column} IS NULL`;
	if (typeof value !== "object" || value instanceof Date)
		return Prisma.sql`${column} = ${parameter(value, enumName)}`;
	const filter = value as Record<string, unknown>;
	const insensitive = filter.mode === "insensitive";
	const field = insensitive ? Prisma.sql`lower(${column})` : column;
	return combine(
		Object.entries(filter)
			.filter(([key, operand]) => key !== "mode" && operand !== undefined)
			.map(([key, operand]) => {
				const bind = (value: unknown) =>
					insensitive
						? Prisma.sql`lower(${value})`
						: parameter(value, enumName);
				switch (key) {
					case "equals":
						if (operand === null) return Prisma.sql`${column} IS NULL`;
						return insensitive
							? Prisma.sql`${column} ILIKE ${operand}`
							: Prisma.sql`${column} = ${bind(operand)}`;
					case "not":
						return Prisma.sql`NOT (${scalar(column, operand, enumName)})`;
					case "in":
						if (!Array.isArray(operand))
							throw new Error("Invalid mail filter list");
						return operand.length
							? Prisma.sql`${field} IN (${Prisma.join(operand.map(bind))})`
							: Prisma.sql`FALSE`;
					case "lte":
						return Prisma.sql`${column} <= ${parameter(operand, enumName)}`;
					case "gt":
						return Prisma.sql`${column} > ${parameter(operand, enumName)}`;
					case "contains":
						return insensitive
							? Prisma.sql`${column} ILIKE ${`%${operand}%`}`
							: Prisma.sql`${column} LIKE ${`%${operand}%`}`;
					default:
						throw new Error(`Unsupported mail filter operator: ${key}`);
				}
			}),
		"AND",
	);
}

function parameter(value: unknown, enumName?: string) {
	return enumName
		? Prisma.sql`${value}::${identifier(enumName)}`
		: Prisma.sql`${value}`;
}

const scalarFields: Record<string, readonly string[]> = {
	emailMessage: [
		"id",
		"threadId",
		"syncedByUserId",
		"fromEmail",
		"fromName",
		"subject",
		"snippet",
		"direction",
		"deletedAt",
		"isRead",
	],
	emailMessageSync: [
		"id",
		"userId",
		"source",
		"inbox",
		"direction",
		"providerSent",
		"mailboxAddress",
		"mailboxAccountId",
		"providerDeletedAt",
	],
	emailThread: ["id", "companyId"],
	mailPersonalState: ["userId", "deletedAt"],
	company: ["id", "poolState"],
	customerResourceShare: ["kind", "recipientId"],
	user: ["id", "disabledAt"],
	member: ["userId", "organizationId", "role"],
	mailboxShare: ["recipientId"],
	mailWork: ["threadId", "ownerId", "status", "snoozedUntil", "followUpAt"],
	mailboxAccount: ["id", "userId", "legacyDefault"],
	mailboxAccountGrant: ["recipientId", "canRead"],
	mailboxAccountFolder: ["id", "mailboxAccountId", "kind", "path"],
	zohoMailbox: ["id", "userId"],
	zohoMailboxFolder: ["id", "kind", "path"],
};

const enums: Record<string, Record<string, string>> = {
	emailMessage: { direction: "EmailDirection" },
	emailMessageSync: { direction: "EmailDirection" },
	company: { poolState: "CustomerPoolState" },
	customerResourceShare: { kind: "CustomerResourceShareKind" },
	mailWork: { status: "MailWorkStatus" },
	mailboxAccountFolder: { kind: "ZohoMailboxFolderKind" },
	zohoMailboxFolder: { kind: "ZohoMailboxFolderKind" },
};

type Filter = Record<string, unknown>;
type Bindings = ReadonlyMap<string, Prisma.Sql>;

function predicate(
	table: string,
	alias: string,
	where: Filter,
	depth: number,
	bindings?: Bindings,
): Prisma.Sql {
	const column = (name: string) =>
		Prisma.sql`${identifier(alias)}.${identifier(name)}`;
	return combine(
		Object.entries(where)
			.filter(([, value]) => value !== undefined)
			.map(([key, value]) => {
				if (key === "AND" || key === "OR" || key === "NOT") {
					const entries = Array.isArray(value) ? value : [value];
					const parts = entries.map((entry) =>
						predicate(table, alias, entry, depth, bindings),
					);
					return key === "NOT"
						? combine(
								parts.map((part) => Prisma.sql`NOT ${part}`),
								"AND",
							)
						: combine(parts, key);
				}
				const relation = relations[table]?.[key];
				if (!relation) {
					if (!scalarFields[table]?.includes(key))
						throw new Error(`Unsupported mail filter field: ${table}.${key}`);
					const binding =
						typeof value === "string"
							? bindings?.get(`${key}:${value}`)
							: undefined;
					if (binding) return Prisma.sql`${column(key)} = ${binding}`;
					return scalar(column(key), value, enums[table]?.[key]);
				}

				const [related, localKey, foreignKey] = relation;
				const filter = value as Filter | null;
				const child = `related${depth}`;
				const exists = (condition: unknown) => Prisma.sql`EXISTS (
					SELECT 1 FROM ${identifier(related)} ${identifier(child)}
					WHERE ${identifier(child)}.${identifier(foreignKey)} = ${column(localKey)}
					  AND ${predicate(related, child, (condition ?? {}) as Filter, depth + 1, bindings)}
				)`;
				if (filter === null || ("is" in filter && filter.is === null))
					return Prisma.sql`NOT ${exists({})}`;
				if ("some" in filter) return exists(filter.some);
				if ("none" in filter) return Prisma.sql`NOT ${exists(filter.none)}`;
				return exists("is" in filter ? filter.is : filter);
			}),
		"AND",
	);
}

export function mailMessagePredicate(
	where: Prisma.EmailMessageWhereInput,
	folderPath?: string,
) {
	return predicate(
		"emailMessage",
		"m",
		where,
		1,
		folderPath === undefined
			? undefined
			: new Map([[`path:${folderPath}`, Prisma.sql`candidate.path`]]),
	);
}

export function mailAssigneePredicate() {
	const placeholder = "\0";
	const userId = Prisma.sql`candidate."userId"`;
	const bindings = new Map(
		["syncedByUserId", "userId", "recipientId"].map(
			(field) => [`${field}:${placeholder}`, userId] as const,
		),
	);
	return predicate(
		"emailMessage",
		"m",
		readableMailMessages(placeholder),
		1,
		bindings,
	);
}

export function mailWorkPredicate(where: Prisma.MailWorkWhereInput) {
	return predicate("mailWork", "w", where, 1);
}
