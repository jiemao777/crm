import type { Db, Prisma } from "@crm/db";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { customerTimeZone } from "@crm/db/customer-time-zone";
import { ownMailMessages } from "@crm/db/mail-access";
import { replyQueueMessages } from "../mail-work/reply-queue";
import {
	receivableOrderSelect,
	receivableOrderWhere,
	summarizeReceivables,
} from "../receipts/receipts.logic";

const HTML_ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
	ndash: "–",
	mdash: "—",
	times: "×",
	hellip: "…",
	lsquo: "‘",
	rsquo: "’",
	ldquo: "“",
	rdquo: "”",
};

export function cleanMailSnippet(raw: string | null | undefined) {
	if (!raw) return null;
	const decoded = raw
		.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
		.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
			String.fromCodePoint(Number.parseInt(hex, 16)),
		)
		.replace(/&([a-zA-Z]+);/g, (full, name) => HTML_ENTITIES[name] ?? full)
		.replace(/\s+/g, " ")
		.trim();
	return decoded ? decoded.slice(0, 160) : null;
}

export async function hubCompanies(
	db: Db,
	ids: string[],
	visible: Prisma.CompanyWhereInput | null,
	orderScope: Prisma.SalesOrderWhereInput,
) {
	const where = {
		AND: [
			{ id: { in: [...new Set(ids)] } },
			activeCustomerScope(),
			visible ?? { id: { in: [] } },
		],
	};
	const companies =
		ids.length && visible
			? await db.company.findMany({
					where,
					select: {
						id: true,
						name: true,
						timezone: true,
						country: true,
						countryCode: true,
					},
				})
			: [];
	const orders = companies.length
		? await db.salesOrder.findMany({
				where: {
					AND: [
						receivableOrderWhere(),
						orderScope,
						{ companyId: { in: companies.map((c) => c.id) } },
					],
				},
				select: receivableOrderSelect,
			})
		: [];
	const groups = new Map<string, typeof orders>();
	for (const order of orders) {
		if (!order.companyId) continue;
		const group = groups.get(order.companyId);
		if (group) group.push(order);
		else groups.set(order.companyId, [order]);
	}
	return new Map(
		companies.map((company) => {
			const balance = summarizeReceivables(groups.get(company.id) ?? []);
			return [
				company.id,
				{
					id: company.id,
					name: company.name,
					localTimeZone: customerTimeZone(company),
					activeOrder: balance.orderCount
						? {
								count: balance.orderCount,
								currency: "CNY",
								totalCents: balance.unconvertedCount
									? null
									: balance.outstandingCents,
							}
						: null,
				},
			] as const;
		}),
	);
}

const day = 86400000;
export async function waitingMessages(
	db: Db,
	userId: string,
	visible: Prisma.CompanyWhereInput | null,
	now: Date,
) {
	const end = new Date(+now - 3 * day),
		start = new Date(+now - 30 * day);
	const active = replyQueueMessages(userId);
	const own = ownMailMessages(userId);
	const fields = {
		id: true,
		direction: true,
		subject: true,
		snippet: true,
		sentAt: true,
		recipients: true,
		_count: { select: { attachments: true } },
	} as const;
	const select = {
		...fields,
		thread: {
			select: {
				id: true,
				companyId: true,
				work: { select: { version: true } },
				messages: {
					where: active,
					orderBy: [{ sentAt: "desc" }, { id: "desc" }],
					take: 1,
					select: { id: true },
				},
			},
		},
	} satisfies Prisma.EmailMessageSelect;
	type Candidate = Prisma.EmailMessageGetPayload<{ select: typeof select }>;
	const items: {
		threadId: string;
		messageId: string;
		companyId: string;
		subject: string;
		snippet: string | null;
		attachmentCount: number;
		daysSilent: number;
		lastMessageAt: string;
		toEmail: string;
		toName: string | null;
		workItemId: string | null;
		version: number | null;
	}[] = [];
	if (!visible) return items;
	const seenThreads = new Set<string>();
	const scan = async (tracked: boolean, cutoff: Date, newestFirst: boolean) => {
		let cursor: string | undefined;
		while (items.length < 8) {
			const rows: Candidate[] = await db.emailMessage.findMany({
				where: {
					AND: tracked ? [active] : [active, own],
					direction: "OUTBOUND",
					sentAt: { lte: end, ...(!tracked ? { gte: cutoff } : {}) },
					thread: {
						company: { is: { AND: [visible, activeCustomerScope()] } },
						work: tracked
							? {
									is: {
										ownerId: userId,
										status: "WAITING",
										updatedAt: { lte: end },
										OR: [
											{ snoozedUntil: null },
											{ snoozedUntil: { lte: now } },
										],
									},
								}
							: null,
						messages: { none: { AND: [active], sentAt: { gt: end } } },
					},
				},
				select,
				orderBy: newestFirst
					? [{ sentAt: "desc" }, { id: "desc" }]
					: [{ sentAt: "asc" }, { id: "asc" }],
				take: 48,
				...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
			});
			for (const m of rows) {
				const row = m.thread;
				if (
					!row.companyId ||
					row.messages[0]?.id !== m.id ||
					seenThreads.has(row.id)
				)
					continue;
				const recipient = Array.isArray(m.recipients)
					? m.recipients.find(
							(r) =>
								r &&
								typeof r === "object" &&
								!Array.isArray(r) &&
								r.kind === "to" &&
								typeof r.email === "string",
						)
					: null;
				if (
					!recipient ||
					typeof recipient !== "object" ||
					Array.isArray(recipient) ||
					typeof recipient.email !== "string"
				)
					continue;
				seenThreads.add(row.id);
				items.push({
					threadId: row.id,
					messageId: m.id,
					companyId: row.companyId,
					subject: m.subject?.trim() || "(无主题)",
					snippet: cleanMailSnippet(m.snippet),
					attachmentCount: m._count.attachments,
					lastMessageAt: m.sentAt.toISOString(),
					daysSilent: Math.floor((+now - +m.sentAt) / day),
					toEmail: recipient.email,
					toName: typeof recipient.name === "string" ? recipient.name : null,
					workItemId: row.work ? row.id : null,
					version: row.work?.version ?? null,
				});
				if (items.length === 8) break;
			}
			if (rows.length < 48) break;
			cursor = rows.at(-1)?.id;
		}
	};
	await scan(true, start, false);
	await scan(false, start, false);
	if (items.length === 0) {
		await scan(false, new Date(+now - 90 * day), true);
	}
	return items;
}
