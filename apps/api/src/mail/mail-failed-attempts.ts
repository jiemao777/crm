import type { Db, Prisma } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import {
	BadRequestException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { currentAccess } from "../access/access-context";
import { assertMailDraftSourceReadable } from "../google/mail-draft-access";
import { mailPartyMatches, mailPartyPhrase } from "./mail-address-terms";
import {
	type DeliverySnapshot,
	mailDeliverySnapshotSchema,
} from "./mail-delivery";
import type { MailListInput } from "./mail-list";
import { recentMailSince } from "./mail-recent-window";

const attachmentSelect = {
	id: true,
	filename: true,
	mimeType: true,
	size: true,
} as const;
type Attempt = Prisma.EmailSendAttemptGetPayload<{
	include: { attachments: { select: typeof attachmentSelect } };
}>;

async function readableSnapshot(db: Db, row: Attempt, owners: string[]) {
	const parsed = mailDeliverySnapshotSchema.safeParse(row.snapshot);
	if (!parsed.success) return null;
	if (!owners.includes(parsed.data.senderOwnerId ?? row.userId)) return null;
	if (
		parsed.data.senderAccountId &&
		row.senderAccountId &&
		parsed.data.senderAccountId !== row.senderAccountId
	)
		return null;
	const accountId = parsed.data.senderAccountId ?? row.senderAccountId;
	if (
		accountId &&
		!(await db.mailboxAccount.findFirst({
			where: {
				id: accountId,
				userId: parsed.data.senderOwnerId ?? row.userId,
				user: { disabledAt: null },
			},
			select: { id: true },
		}))
	)
		return null;
	try {
		await assertMailDraftSourceReadable(db, row.userId, parsed.data, true);
		return parsed.data;
	} catch (error) {
		if (
			error instanceof ForbiddenException ||
			error instanceof NotFoundException
		)
			return null;
		throw error;
	}
}

function includes(value: string | null | undefined, term: string | undefined) {
	return (
		!term?.trim() || !!value?.toLowerCase().includes(term.trim().toLowerCase())
	);
}

function textMatches(
	row: Attempt,
	snapshot: DeliverySnapshot,
	input: MailListInput,
) {
	const recipients = [...snapshot.to, ...snapshot.cc];
	const from = row.fromEmail ?? snapshot.actualFrom ?? "";
	const sender = { email: from, name: snapshot.fromName };
	const to = recipients.map((entry) => entry.email).join(" ");
	const query = input.q?.trim();
	const attachments = row.attachments.map((entry) => entry.filename).join(" ");
	if (query) {
		const values =
			input.keywordField === "subject"
				? [snapshot.subject]
				: input.keywordField === "body"
					? [snapshot.body]
					: input.keywordField === "attachment"
						? [attachments]
						: [snapshot.subject, snapshot.body, from, to, attachments];
		if (!values.some((value) => includes(value, query))) return false;
	}
	if (!includes(attachments, input.attachment)) return false;
	const hasAttachment = row.attachments.length > 0;
	const attachmentFilter =
		input.attachmentFilter ?? (input.hasAttachment ? "has" : "all");
	if (attachmentFilter === "has" && !hasAttachment) return false;
	if (attachmentFilter === "none" && hasAttachment) return false;
	if (mailPartyPhrase(input.address) !== undefined) {
		if (!mailPartyMatches([sender, ...recipients], input.address)) return false;
	} else {
		const matches = [
			mailPartyPhrase(input.from) !== undefined
				? mailPartyMatches([sender], input.from)
				: undefined,
			mailPartyPhrase(input.to) !== undefined
				? mailPartyMatches(recipients, input.to)
				: undefined,
		].filter((value) => value !== undefined);
		if (
			matches.length &&
			!(input.addressMatch === "ANY"
				? matches.some(Boolean)
				: matches.every(Boolean))
		)
			return false;
	}
	return true;
}

async function linkedMatches(
	db: Db,
	row: Attempt,
	snapshot: DeliverySnapshot,
	input: MailListInput,
) {
	if (
		!input.companyId &&
		!input.contactId &&
		!input.companySearch?.trim() &&
		(!input.link || input.link === "all")
	)
		return true;
	const originalMessage = snapshot.originMessageId
		? await db.emailMessage.findFirst({
				where: {
					id: snapshot.originMessageId,
					AND: [ownMailMessages(snapshot.senderOwnerId ?? row.userId)],
				},
				select: { thread: { select: { companyId: true, contactId: true } } },
			})
		: null;
	const original =
		originalMessage?.thread ??
		(snapshot.threadId
			? await db.emailThread.findFirst({
					where: {
						id: snapshot.threadId,
						messages: {
							some: ownMailMessages(snapshot.senderOwnerId ?? row.userId),
						},
					},
					select: { companyId: true, contactId: true },
				})
			: null);
	const linked = !!(original?.companyId || original?.contactId);
	if (
		(input.link === "linked" && !linked) ||
		(input.link === "unlinked" && linked)
	)
		return false;
	if (
		(input.companyId && original?.companyId !== input.companyId) ||
		(input.contactId && original?.contactId !== input.contactId)
	)
		return false;
	const query = input.companySearch?.trim();
	if (!query) return true;
	const scopes = currentAccess();
	const text = { contains: query, mode: "insensitive" as const };
	const [company, contact] = await Promise.all([
		original?.companyId
			? db.company.findFirst({
					where: {
						id: original.companyId,
						AND: [
							scopes?.readScopes?.Company ??
								scopes?.scopes.Company ?? { id: { in: [] } },
						],
						OR: [
							"name",
							"shortName",
							"customerNumber",
							"domain",
							"website",
							"email",
							"phone",
						].map((key) => ({ [key]: text })),
					},
					select: { id: true },
				})
			: null,
		original?.contactId
			? db.contact.findFirst({
					where: {
						id: original.contactId,
						AND: [
							scopes?.readScopes?.Contact ??
								scopes?.scopes.Contact ?? { id: { in: [] } },
						],
						OR: ["firstName", "lastName", "nickname", "email", "phone"].map(
							(key) => ({ [key]: text }),
						),
					},
					select: { id: true },
				})
			: null,
	]);
	return !!(company || contact);
}

function present(row: Attempt, snapshot: DeliverySnapshot) {
	return {
		id: row.id,
		subordinateId: row.userId,
		subject: snapshot.subject,
		fromEmail: row.fromEmail ?? snapshot.actualFrom ?? "",
		fromName: snapshot.fromName,
		to: snapshot.to,
		cc: snapshot.cc,
		startedAt: row.startedAt.toISOString(),
		outcome: row.outcome,
		attachments: row.attachments,
	};
}

export async function failedAttemptDetail(
	db: Db,
	subordinateId: string,
	attemptId: string,
) {
	const row = await db.emailSendAttempt.findFirst({
		where: { id: attemptId, userId: subordinateId, outcome: "REJECTED" },
		include: { attachments: { select: attachmentSelect } },
	});
	if (!row) throw new NotFoundException("没有此发送失败记录的访问权限");
	const snapshot = await readableSnapshot(db, row, [subordinateId]);
	if (!snapshot) throw new NotFoundException("没有此发送失败记录的访问权限");
	return {
		...present(row, snapshot),
		body: snapshot.body,
		canReply: false,
		canManage: false,
	};
}

export async function listFailedAttempts(
	db: Db,
	owners: string[],
	input: MailListInput & { recentDays?: number; recentTimeZone?: string },
) {
	const ids = [...new Set(input.mailboxAccountIds ?? [])];
	const accounts = ids.length
		? await db.mailboxAccount.findMany({
				where: {
					id: { in: ids },
					userId: { in: owners },
					user: { disabledAt: null },
				},
				select: { id: true, userId: true, email: true, legacyDefault: true },
			})
		: [];
	if (accounts.length !== ids.length)
		throw new NotFoundException(
			"Mailbox account not found in the selected subordinate scope.",
		);
	if (
		!owners.length ||
		input.mailDirection === "received" ||
		!["all", "sent"].includes(input.folder) ||
		input.starredOnly ||
		input.starState === "starred" ||
		input.pinState === "pinned" ||
		input.labelIds?.length ||
		(input.replyState && input.replyState !== "all") ||
		input.systemTagIds?.length ||
		input.category
	)
		return { items: [], nextCursor: null };
	const after = input.after ? new Date(input.after) : undefined;
	const recentSince = input.recentDays
		? recentMailSince(input.recentDays, input.recentTimeZone)
		: undefined;
	const before = input.before
		? new Date(
				input.before.length === 10
					? `${input.before}T00:00:00.000Z`
					: input.before,
			)
		: undefined;
	if (before && input.before?.length === 10)
		before.setUTCDate(before.getUTCDate() + 1);
	const conditions: Prisma.EmailSendAttemptWhereInput[] = [
		{ userId: { in: owners }, outcome: "REJECTED" },
	];
	if (after || recentSince)
		conditions.push({
			startedAt: {
				gte:
					after && (!recentSince || after > recentSince) ? after : recentSince,
			},
		});
	if (before) conditions.push({ startedAt: { lt: before } });
	if (ids.length)
		conditions.push({
			OR: [
				{ senderAccountId: { in: ids } },
				...accounts
					.filter((account) => account.legacyDefault)
					.map((account) => ({
						senderAccountId: null,
						userId: account.userId,
						fromEmail: { equals: account.email, mode: "insensitive" as const },
					})),
			],
		});
	if (input.cursor) {
		const [time, id, extra] = input.cursor.split("|");
		const at = new Date(time ?? "");
		if (!id || extra || !Number.isFinite(at.getTime()))
			throw new BadRequestException("Invalid failure cursor.");
		conditions.push({
			OR: [{ startedAt: { lt: at } }, { startedAt: at, id: { lt: id } }],
		});
	}
	const rows = await db.emailSendAttempt.findMany({
		where: { AND: conditions },
		orderBy: [{ startedAt: "desc" }, { id: "desc" }],
		take: 251,
		include: { attachments: { select: attachmentSelect } },
	});
	const limit = input.limit ?? 50;
	const items: ReturnType<typeof present>[] = [];
	let last: Attempt | undefined;
	let lastMatched: Attempt | undefined;
	let hasLookahead = false;
	let scanned = 0;
	for (const row of rows.slice(0, 250)) {
		last = row;
		scanned++;
		const snapshot = await readableSnapshot(db, row, owners);
		if (
			!snapshot ||
			!textMatches(row, snapshot, input) ||
			!(await linkedMatches(db, row, snapshot, input))
		)
			continue;
		if (items.length === limit) {
			hasLookahead = true;
			break;
		}
		items.push(present(row, snapshot));
		lastMatched = row;
	}
	const next = hasLookahead
		? lastMatched
		: rows.length > scanned
			? last
			: undefined;
	return {
		items,
		nextCursor: next ? `${next.startedAt.toISOString()}|${next.id}` : null,
	};
}
