import { type Db, Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type {
	EventPage,
	InquiryOrigin,
	InquiryRow,
	OperationsEvent,
	QueueView,
	Snapshot,
} from "./model";
import { assignmentBacklogHours, dueSoonHours } from "./model";

type Tx = Prisma.TransactionClient;
const pageSize = 10;
const liveRows = Prisma.sql`FROM "websiteInquiry" i JOIN "emailMessage" m ON m.id=i."messageId" AND m."deletedAt" IS NULL`;
const title = Prisma.sql`COALESCE(NULLIF(i."companyName",''),NULLIF(i."customerName",''),NULLIF(i."customerEmail",''),m.subject,i."messageId")`;
async function dataWindow(tx: Tx) {
	const [settings, time] = await Promise.all([
		tx.websiteInquirySettings.findUnique({
			where: { id: WORKSPACE_ID },
			select: { overdueHours: true, reminderRevision: true },
		}),
		tx.$queryRaw<
			{ now: Date; midnight: Date }[]
		>`SELECT timezone('UTC',transaction_timestamp()) AS now,
 timezone('UTC',date_trunc('day', timezone('Asia/Shanghai',transaction_timestamp())) AT TIME ZONE 'Asia/Shanghai') AS midnight`,
	]);
	const clock = time[0];
	if (!clock) throw new Error("Missing database clock");
	return {
		hours: settings?.overdueHours ?? 24,
		revision: settings?.reminderRevision ?? 0,
		...clock,
	};
}
export async function readQueue(
	db: Db,
	view: QueueView,
	search: string,
	page: number,
	pin = "",
	ownerId = "",
	origin: InquiryOrigin = "all",
): Promise<Snapshot> {
	return db.$transaction(
		async (tx) => {
			const { hours, now, midnight } = await dataWindow(tx);
			const overdueCutoff = new Date(+now - hours * 3600000);
			const warningCutoff = new Date(
				+overdueCutoff + Math.min(hours, dueSoonHours) * 3600000,
			);
			const where = {
				all: Prisma.sql`TRUE`,
				pending: Prisma.sql`i.status='UNASSIGNED'`,
				aged: Prisma.sql`i.status='UNASSIGNED' AND i."receivedAt"<=${new Date(+now - assignmentBacklogHours * 3600000)}`,
				waiting: Prisma.sql`i.status='ASSIGNED'`,
				dueSoon: Prisma.sql`i.status='ASSIGNED' AND i."assignedAt">${overdueCutoff} AND i."assignedAt"<=${warningCutoff}`,
				overdue: Prisma.sql`i.status='ASSIGNED' AND i."assignedAt"<=${overdueCutoff}`,
				today: Prisma.sql`i."receivedAt">=${midnight} AND i."receivedAt"<${new Date(+midnight + 86400000)}`,
			};
			const term = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
			const textMatch = search
				? Prisma.sql`AND (i."companyName" ILIKE ${term} OR i."customerName" ILIKE ${term} OR i."customerEmail" ILIKE ${term} OR i.request ILIKE ${term} OR m.subject ILIKE ${term})`
				: Prisma.empty;
			const imported = Prisma.sql`i."messageId" IN (SELECT a."targetId" FROM "accessAudit" a WHERE a.action='websiteInquiry.historyImport')`;
			const originMatch =
				origin === "all"
					? Prisma.empty
					: Prisma.sql`AND (${imported})=${origin === "imported"}`;
			const match = Prisma.sql`${textMatch} ${originMatch} ${ownerId ? Prisma.sql`AND i."ownerId"=${ownerId}` : Prisma.empty}`;
			const [counts] = await tx.$queryRaw<
				[Record<QueueView, number> & { matched: number }]
			>`SELECT count(*)::int AS all,
 count(*) FILTER (WHERE ${where.pending})::int AS pending,count(*) FILTER (WHERE ${where.waiting})::int AS waiting,
 count(*) FILTER (WHERE ${where.aged})::int AS aged,count(*) FILTER (WHERE ${where.dueSoon})::int AS "dueSoon",
 count(*) FILTER (WHERE ${where.overdue})::int AS overdue,count(*) FILTER (WHERE ${where.today})::int AS today,
 count(*) FILTER (WHERE (${where[view]}) ${match})::int AS matched ${liveRows}`;
			const actualPage = Math.min(
				page,
				Math.max(1, Math.ceil(counts.matched / pageSize)),
			);
			const fields = Prisma.sql`SELECT i."messageId",${title} AS title,i.country,left(i.request,260) AS request,i."receivedAt",i."assignedAt",u.name AS owner,i."ownerId",i.status,i.version,${imported} AS imported ${liveRows} LEFT JOIN "user" u ON u.id=i."ownerId"`;
			type RawRow = Omit<InquiryRow, "receivedAt" | "assignedAt"> & {
				receivedAt: Date;
				assignedAt: Date | null;
			};
			const chronological = ["waiting", "dueSoon", "overdue"].includes(view)
				? Prisma.sql`i."assignedAt" ASC NULLS LAST`
				: ["pending", "aged"].includes(view)
					? Prisma.sql`i."receivedAt" ASC`
					: Prisma.sql`i."receivedAt" DESC`;
			const [rows, alerts, workloads] = await Promise.all([
				tx.$queryRaw<
					RawRow[]
				>`${fields} WHERE (${where[view]}) ${match} ORDER BY ${pin && view === "pending" ? Prisma.sql`(i."messageId"=${pin}) DESC,` : Prisma.empty}${chronological},i."messageId" LIMIT ${pageSize} OFFSET ${(actualPage - 1) * pageSize}`,
				tx.$queryRaw<
					RawRow[]
				>`${fields} WHERE ${where.overdue} ORDER BY i."assignedAt",i."messageId" LIMIT 3`,
				tx.$queryRaw<
					Snapshot["workloads"]
				>`SELECT i."ownerId",u.name,count(*)::int AS pending,
 count(*) FILTER (WHERE ${where.overdue})::int AS overdue ${liveRows}
 JOIN "user" u ON u.id=i."ownerId" WHERE ${where.waiting} GROUP BY i."ownerId",u.name`,
			]);
			const serialize = (row: RawRow): InquiryRow => ({
				...row,
				receivedAt: row.receivedAt.toISOString(),
				assignedAt: row.assignedAt?.toISOString() ?? null,
			});
			const { matched, ...totals } = counts;
			return {
				counts: totals,
				workloads,
				rows: rows.map(serialize),
				alerts: alerts.map(serialize),
				total: matched,
				page: actualPage,
				hours,
				now: now.toISOString(),
			};
		},
		{ isolationLevel: "RepeatableRead" },
	);
}
export async function readEvents(
	db: Db,
	since: Date | null,
	end: Date | null,
	afterAt: Date | null,
	afterId: string,
): Promise<EventPage> {
	return db.$transaction(
		async (tx) => {
			const { now, hours, revision } = await dataWindow(tx);
			const until = end && end < now ? end : now;
			const from = since ?? new Date(+until - 30 * 86400000);
			const period = Prisma.sql`make_interval(hours=>${hours}::int)`;
			const limit = since ? 101 : 4;
			type Raw = Omit<OperationsEvent, "at" | "observedAt"> & {
				at: Date;
				observedAt: Date;
			};
			const raw = await tx.$queryRaw<Raw[]>`WITH changes AS (
 SELECT a.id,a."targetId" AS msg,a."createdAt" AS at,a.action,a."after"->>'ownerId' AS owner,
 lead(a."createdAt") OVER(PARTITION BY a."targetId" ORDER BY a."createdAt",a.id) AS ended
 FROM "accessAudit" a WHERE a.action IN ('websiteInquiry.ASSIGN','websiteInquiry.RETURN','websiteInquiry.INVALID','websiteInquiry.RESTORE')
 AND a."createdAt">=${from}::timestamp-${period} AND a."createdAt"<=${until}
 ), assignments AS (
 SELECT msg,id,at,owner,ended FROM changes WHERE action='websiteInquiry.ASSIGN'
 UNION ALL
 SELECT i."messageId",'record:'||i."messageId",i."assignedAt",i."ownerId",NULL::timestamp
 FROM "websiteInquiry" i WHERE i.status IN ('ASSIGNED','REPLIED') AND i."assignerId" IS NOT NULL
 AND i."assignedAt" BETWEEN ${from}::timestamp-${period} AND ${until}
 AND NOT EXISTS(SELECT 1 FROM changes c WHERE c.msg=i."messageId" AND c.action='websiteInquiry.ASSIGN')
 ), events AS (
 SELECT i."messageId" AS msg,'arrival:'||i."messageId" AS id,'arrival' AS kind,i."receivedAt" AS at,m."createdAt" AS seen,NULL::text AS owner
 ${liveRows} WHERE m."createdAt" BETWEEN ${from} AND ${until}
 AND NOT EXISTS(SELECT 1 FROM "accessAudit" a WHERE a."targetId"=i."messageId" AND a.action='websiteInquiry.historyImport')
 UNION ALL SELECT msg,'assign:'||id,'assign',at,at,owner FROM changes WHERE action='websiteInquiry.ASSIGN'
 UNION ALL SELECT s.msg,'alert:'||s.id||':'||${revision}::text,'alert',s.at+${period},s.at+${period},s.owner FROM assignments s
 JOIN "websiteInquiry" i ON i."messageId"=s.msg WHERE (s.ended IS NULL OR s.ended>s.at+${period})
 AND (i."firstReplyAt" IS NULL OR i."firstReplyAt">s.at+${period})
 UNION ALL SELECT i."messageId",'reply:'||i."messageId",'reply',i."firstReplyAt",COALESCE(ex.at,i."firstReplyAt"),i."ownerId"
 FROM "websiteInquiry" i LEFT JOIN (
 SELECT "targetId",max("createdAt") AS at FROM "accessAudit" WHERE action='websiteInquiry.REPLIED_EXTERNAL' GROUP BY "targetId"
 ) ex ON ex."targetId"=i."messageId" WHERE i.status='REPLIED' AND i."firstReplyAt" IS NOT NULL
 )
 SELECT e.id,e.msg AS "messageId",e.kind,e.at,e.seen AS "observedAt",${title} AS title,i.country,u.name AS owner,e.owner AS "ownerId"
 FROM events e JOIN "websiteInquiry" i ON i."messageId"=e.msg JOIN "emailMessage" m ON m.id=e.msg AND m."deletedAt" IS NULL
 LEFT JOIN "user" u ON u.id=e.owner WHERE e.seen BETWEEN ${from} AND ${until}
 ${afterAt ? Prisma.sql`AND (e.seen,e.id)>(${afterAt}::timestamp,${afterId}::text)` : Prisma.empty}
 ORDER BY ${since ? Prisma.sql`e.seen ASC,e.id ASC` : Prisma.sql`e.seen DESC,e.id DESC`} LIMIT ${limit}`;
			return {
				until: until.toISOString(),
				more: !!since && raw.length === limit,
				events: raw.slice(0, since ? 100 : 4).map((e) => ({
					...e,
					at: e.at.toISOString(),
					observedAt: e.observedAt.toISOString(),
				})),
			};
		},
		{ isolationLevel: "RepeatableRead" },
	);
}
