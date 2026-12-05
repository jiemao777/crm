import type { Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { ordinaryActivityPoolBoundary } from "@crm/db/access-runtime";
import {
	customerActivityMailTrailBoundary,
	customerActivityNonFollowerMail,
	followerMailMessages,
} from "@crm/db/customer-activity-mail";
import { readableMailMessages } from "@crm/db/mail-access";
import { AccessService } from "../access/access.service";
import { stripHtml } from "../google/mime";
import { mailCopyProjection, mailCopyWhere } from "../mail/mail-copy-direction";
import { readableMailFolderContext } from "../mail/mail-folder-access";

export type CustomerLatestActivity = {
	kind: "mail-in" | "mail-out" | "note" | "meeting" | "task" | "other";
	text: string;
	at: string;
};

export function ordinaryCustomerActivityKind(row: {
	type: string;
	subject: string | null;
	meta?: Prisma.JsonValue;
}): CustomerLatestActivity["kind"] {
	const migration =
		row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)
			? row.meta.okkiMigration
			: null;
	if (
		row.type === "EMAIL" &&
		migration &&
		typeof migration === "object" &&
		!Array.isArray(migration) &&
		migration.sourceType === "邮件"
	) {
		if (row.subject?.startsWith("发送给")) return "mail-out";
		if (row.subject?.startsWith("收到")) return "mail-in";
	}
	if (row.type === "NOTE" || row.type === "EMAIL") return "note";
	if (row.type === "MEETING") return "meeting";
	if (row.type === "TASK") return "task";
	return "other";
}

export function customerActivityPreview(text: string | null | undefined) {
	return Array.from(
		stripHtml(text ?? "")
			.replace(/\s+/g, " ")
			.trim(),
	)
		.slice(0, 80)
		.join("");
}

export function newestCustomerActivity(
	candidates: { key: string; value: CustomerLatestActivity }[],
): CustomerLatestActivity | null {
	return (
		candidates.sort(
			(a, b) =>
				Date.parse(b.value.at) - Date.parse(a.value.at) ||
				b.key.localeCompare(a.key),
		)[0]?.value ?? null
	);
}

export async function customerLatestActivities(
	db: Db,
	companyIds: string[],
	userId?: string,
): Promise<Map<string, CustomerLatestActivity>> {
	if (!companyIds.length || !userId) return new Map();
	const effective = await new AccessService(db).effective(userId);
	const canReadMail =
		!effective.enabled ||
		grantScopes(effective.grants, "mail", "read").length > 0;
	const canReadActivity =
		!effective.enabled ||
		grantScopes(effective.grants, "followup", "read").length > 0;
	const folder = canReadMail ? await readableMailFolderContext(db, userId) : {};
	return db.$transaction(
		async (tx) => {
			const activityWhere: Prisma.ActivityWhereInput = {
				emailThreadId: null,
				AND: [
					ordinaryActivityPoolBoundary(),
					...(canReadActivity ? [] : [{ id: { in: [] } }]),
				],
			};
			const select = {
				id: true,
				type: true,
				body: true,
				subject: true,
				meta: true,
				occurredAt: true,
				createdAt: true,
			} as const;
			const where = { id: { in: companyIds }, poolState: "PRIVATE" as const };
			const [dated, undated, nonFollowerMail] = await Promise.all([
				tx.company.findMany({
					where,
					select: {
						id: true,
						ownerId: true,
						followingMembers: { select: { userId: true } },
						activities: {
							where: { ...activityWhere, occurredAt: { not: null } },
							orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
							take: 1,
							select,
						},
					},
				}),
				tx.company.findMany({
					where,
					select: {
						id: true,
						activities: {
							where: { ...activityWhere, occurredAt: null },
							orderBy: [{ createdAt: "desc" }, { id: "desc" }],
							take: 1,
							select,
						},
					},
				}),
				canReadMail ? customerActivityNonFollowerMail(tx) : false,
			]);
			const candidates = new Map<
				string,
				{ key: string; value: CustomerLatestActivity }[]
			>();
			for (const company of [...dated, ...undated]) {
				const values = candidates.get(company.id) ?? [];
				for (const row of company.activities) {
					values.push({
						key: `activity:${row.id}`,
						value: {
							kind: ordinaryCustomerActivityKind(row),
							text: customerActivityPreview(row.body || row.subject),
							at: (row.occurredAt ?? row.createdAt).toISOString(),
						},
					});
				}
				candidates.set(company.id, values);
			}
			if (canReadMail && dated.length) {
				const groups = new Map<
					string,
					{ companyIds: string[]; userIds: string[] }
				>();
				for (const company of dated) {
					const userIds = nonFollowerMail
						? []
						: [
								...new Set(
									[
										company.ownerId,
										...company.followingMembers.map((row) => row.userId),
									].filter((id): id is string => id !== null),
								),
							].sort();
					const key = JSON.stringify(userIds);
					const group = groups.get(key) ?? { companyIds: [], userIds };
					group.companyIds.push(company.id);
					groups.set(key, group);
				}
				const companyMail: Prisma.EmailMessageWhereInput[] = [
					...groups.values(),
				].map((group) => ({
					thread: { companyId: { in: group.companyIds } },
					...(nonFollowerMail ? {} : followerMailMessages(group.userIds)),
				}));
				const messageWhere: Prisma.EmailMessageWhereInput = {
					AND: [
						readableMailMessages(userId),
						customerActivityMailTrailBoundary(),
						{ OR: companyMail },
					],
					deletedAt: null,
				};
				const candidateThreads = await tx.emailThread.findMany({
					where: { companyId: { in: dated.map((row) => row.id) } },
					select: { id: true, companyId: true },
					take: 2001,
				});
				const bounded = candidateThreads.length <= 2000;
				const maxima = candidateThreads.length
					? await tx.emailMessage.groupBy({
							by: ["threadId"],
							where: {
								...messageWhere,
								...(bounded
									? { threadId: { in: candidateThreads.map((row) => row.id) } }
									: {}),
							},
							_max: { sentAt: true },
						})
					: [];
				const threads = bounded
					? candidateThreads
					: await tx.emailThread.findMany({
							where: { id: { in: maxima.map((row) => row.threadId) } },
							select: { id: true, companyId: true },
						});
				const companies = new Map(
					threads.map((row) => [row.id, row.companyId]),
				);
				const winners = new Map<string, { id: string; at: number }>();
				for (const row of maxima) {
					const companyId = companies.get(row.threadId);
					if (!companyId || !row._max.sentAt) continue;
					const at = row._max.sentAt.getTime();
					const current = winners.get(companyId);
					if (
						!current ||
						at > current.at ||
						(at === current.at && row.threadId > current.id)
					)
						winners.set(companyId, { id: row.threadId, at });
				}
				const mail = winners.size
					? await tx.emailThread.findMany({
							where: { id: { in: [...winners.values()].map((row) => row.id) } },
							select: {
								companyId: true,
								messages: {
									where: messageWhere,
									orderBy: [{ sentAt: "desc" }, { id: "desc" }],
									take: 1,
									select: {
										id: true,
										subject: true,
										snippet: true,
										sentAt: true,
										direction: true,
										syncs: {
											where: mailCopyWhere(folder, userId),
											orderBy: [{ createdAt: "desc" }, { id: "desc" }],
											select: { direction: true, userId: true },
										},
									},
								},
							},
						})
					: [];
				for (const thread of mail) {
					if (!thread.companyId) continue;
					const message = thread.messages[0];
					if (!message) continue;
					const values = candidates.get(thread.companyId) ?? [];
					values.push({
						key: `mail:${message.id}`,
						value: {
							kind:
								mailCopyProjection(message, userId).direction === "OUTBOUND"
									? "mail-out"
									: "mail-in",
							text:
								message.subject?.trim() ||
								customerActivityPreview(message.snippet),
							at: message.sentAt.toISOString(),
						},
					});
					candidates.set(thread.companyId, values);
				}
			}
			const latest = new Map<string, CustomerLatestActivity>();
			for (const [id, values] of candidates) {
				const value = newestCustomerActivity(values);
				if (value) latest.set(id, value);
			}
			return latest;
		},
		{ isolationLevel: "RepeatableRead" },
	);
}
