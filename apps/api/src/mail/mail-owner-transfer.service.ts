import { createHash } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
	ServiceUnavailableException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { appendCustomerHistory } from "../companies/customer-history";
import { customerOwnerTransferInput } from "../companies/customer-owner-transfer.contracts";
import { CustomerOwnerTransferService } from "../companies/customer-owner-transfer.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { MailSharingService } from "./mail-sharing.service";

type Input = z.infer<typeof customerOwnerTransferInput>;
type Row = Record<string, unknown>;
type Snapshot = Record<string, Row[]>;
type Job = {
	id: string;
	actorId: string;
	input: Input;
	source: { actorId: string; sourceAccountId: string; generation: number };
	retain: boolean;
	generation: number;
	status: string;
	before: Snapshot;
	after: Snapshot;
};
type Tx = Prisma.TransactionClient;
const tables = [
	"company",
	"customerFollower",
	"customerResourceShare",
	"emailMessageSync",
	"mailDistribution",
	"mailPersonalState",
	"mailOwnerTransferGrant",
] as const;

function stable(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
	if (value && typeof value === "object")
		return `{${Object.entries(value)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`)
			.join(",")}}`;
	return JSON.stringify(value);
}

export async function ownerTransferAvailable(db: Pick<Db, "$queryRaw">) {
	const [table] = await db.$queryRaw<
		{ present: boolean }[]
	>`SELECT to_regclass('"mailOwnerTransferConfig"') IS NOT NULL AS present`;
	if (!table?.present) return false;
	const [cfg] = await db.$queryRaw<
		{ enabled: boolean }[]
	>`SELECT enabled FROM "mailOwnerTransferConfig" WHERE id='workspace'`;
	return cfg?.enabled === true;
}

export async function recordOwnerMailGrant(
	tx: Tx,
	grant: {
		copyId: string;
		receiptId: string;
		companyId: string;
		messageId: string;
		recipientId: string;
		sourceCopyId: string;
		origin: string;
	},
) {
	const [table] = await tx.$queryRaw<
		{ present: boolean }[]
	>`SELECT to_regclass('"mailOwnerTransferGrant"') IS NOT NULL AS present`;
	if (!table?.present) return;
	await tx.$executeRaw`INSERT INTO "mailOwnerTransferGrant" ("copyId","receiptId","companyId","messageId","recipientId","sourceCopyId",origin) VALUES (${grant.copyId},${grant.receiptId},${grant.companyId},${grant.messageId},${grant.recipientId},${grant.sourceCopyId},${grant.origin}) ON CONFLICT DO NOTHING`;
}

@Injectable()
export class MailOwnerTransferService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async capabilities(actorId: string) {
		const role = await requireWorkspaceRole(this.db, actorId);
		return {
			enabled: await ownerTransferAvailable(this.db),
			canRetain: role === "owner" || role === "admin",
		};
	}

	async submit(
		actorId: string,
		raw: z.input<typeof customerOwnerTransferInput>,
	) {
		const input = customerOwnerTransferInput.parse(raw);
		if (!(await ownerTransferAvailable(this.db))) {
			if (input.retainPreviousOwnerMail)
				throw new ConflictException("邮件交接尚未启用");
			return new CustomerOwnerTransferService(this.db).apply(actorId, input);
		}
		if (input.sharing.mail)
			throw new ConflictException("自动邮件交接已启用，请取消旧的共享邮件选项");
		const role = await requireWorkspaceRole(this.db, actorId);
		if (input.retainPreviousOwnerMail && role !== "owner" && role !== "admin")
			throw new ForbiddenException("只有管理员可保留原负责人邮件");
		const id = `${actorId}:${input.requestId}`;
		const hash = createHash("sha256").update(stable(input)).digest("hex");
		const [existing] = await this.db.$queryRaw<
			{ inputHash: string }[]
		>`SELECT "inputHash" FROM "mailOwnerTransferJob" WHERE id=${id}`;
		if (existing && existing.inputHash !== hash)
			throw new ConflictException("请求标识已用于不同交接");
		if (!existing) {
			const priorReceipt =
				await this.db.customerOwnerTransferReceipt.findUnique({
					where: { actorId_requestId: { actorId, requestId: input.requestId } },
				});
			if (priorReceipt)
				throw new ConflictException("此请求已由旧转交流程完成，请刷新客户状态");
			await new CustomerOwnerTransferService(this.db).prepare(actorId, {
				mode: input.mode,
				companyIds: input.companies.map((c) => c.id),
			});
			const source = await this.db.mailAutoDistributionConfig.findUnique({
				where: { id: WORKSPACE_ID },
				select: { actorId: true, sourceAccountId: true, generation: true },
			});
			if (!source?.actorId || !source.sourceAccountId)
				throw new ConflictException("未配置邮件交接来源");
			await this.db
				.$executeRaw`INSERT INTO "mailOwnerTransferJob" (id,"actorId","requestId","inputHash",input,source,retain,generation) SELECT ${id},${actorId},${input.requestId}::uuid,${hash},${JSON.stringify(input)}::jsonb,${JSON.stringify(source)}::jsonb,${input.retainPreviousOwnerMail ?? false},version FROM "mailOwnerTransferConfig" WHERE id='workspace' AND enabled ON CONFLICT DO NOTHING`;
		}
		const [persisted] = await this.db.$queryRaw<
			{ inputHash: string }[]
		>`SELECT "inputHash" FROM "mailOwnerTransferJob" WHERE id=${id}`;
		if (!persisted || persisted.inputHash !== hash)
			throw new ConflictException("交接配置或请求已变更");
		await this.processOne(id);
		const [job] = await this.db.$queryRaw<
			{ status: string; reason: string | null }[]
		>`SELECT status,reason FROM "mailOwnerTransferJob" WHERE id=${id}`;
		if (job?.status === "DONE") {
			const receipt =
				await this.db.customerOwnerTransferReceipt.findUniqueOrThrow({
					where: { actorId_requestId: { actorId, requestId: input.requestId } },
				});
			return receipt.result as {
				requestId: string;
				companyIds: string[];
				targetUserId: string;
				updated: number;
			};
		}
		if (job?.status === "CONFLICT" || job?.status === "REVERTED")
			throw new ConflictException(job.reason ?? "交接已回退，请重新预览");
		throw new ServiceUnavailableException(
			"交接请求已保存，正在等待恢复；客户与邮件未部分转交，请使用原请求重试",
		);
	}

	private async snapshot(tx: Tx, input: Input): Promise<Snapshot> {
		const ids = input.companies.map((c) => c.id);
		const users = [
			...new Set([
				input.targetUserId,
				...input.companies.flatMap((c) => (c.ownerId ? [c.ownerId] : [])),
			]),
		];
		const result: Snapshot = {};
		for (const table of tables) {
			let predicate: Prisma.Sql;
			if (table === "company")
				predicate = Prisma.sql`x.id IN (${Prisma.join(ids)})`;
			else if (
				table === "customerFollower" ||
				table === "customerResourceShare"
			)
				predicate = Prisma.sql`x."companyId" IN (${Prisma.join(ids)})`;
			else {
				const userColumn =
					table === "mailDistribution" || table === "mailOwnerTransferGrant"
						? "recipientId"
						: "userId";
				predicate = Prisma.sql`x.${Prisma.raw(`"${userColumn}"`)} IN (${Prisma.join(users)}) AND x."messageId" IN (SELECT m.id FROM "emailMessage" m JOIN "emailThread" t ON t.id=m."threadId" WHERE t."companyId" IN (${Prisma.join(ids)}))`;
			}
			const rows = await tx.$queryRaw<{ row: Row }[]>(
				Prisma.sql`SELECT to_jsonb(x) AS row FROM ${Prisma.raw(`"${table}"`)} x WHERE ${predicate} ORDER BY to_jsonb(x)::text`,
			);
			result[table] = rows.map((r) => r.row);
		}
		return result;
	}

	private async dependencies(tx: Tx, companyId: string, userId: string) {
		const [row] = await tx.$queryRaw<{ blocked: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM "emailDraft" d WHERE d."userId"=${userId} AND (d."threadId" IN (SELECT id FROM "emailThread" WHERE "companyId"=${companyId}) OR d."originMessageId" IN (SELECT m.id FROM "emailMessage" m JOIN "emailThread" t ON t.id=m."threadId" WHERE t."companyId"=${companyId})))
      OR EXISTS (SELECT 1 FROM "mailWork" w JOIN "emailThread" t ON t.id=w."threadId" WHERE t."companyId"=${companyId} AND w."ownerId"=${userId})
      OR EXISTS (SELECT 1 FROM "emailMessage" m JOIN "emailThread" t ON t.id=m."threadId" WHERE t."companyId"=${companyId} AND (
        EXISTS (SELECT 1 FROM "mailPersonalState" p WHERE p."messageId"=m.id AND p."userId"=${userId} AND (p.starred OR p.pinned OR p."deletedAt" IS NOT NULL OR p."archivedAt" IS NOT NULL OR p."folderId" IS NOT NULL OR p."notificationsMuted"))
        OR EXISTS (SELECT 1 FROM "mailLabelMessage" p WHERE p."messageId"=m.id AND p."userId"=${userId})
        OR EXISTS (SELECT 1 FROM "mailReadReceipt" p WHERE p."messageId"=m.id AND p."userId"=${userId})
        OR EXISTS (SELECT 1 FROM "emailMessageSync" s WHERE s."messageId"=m.id AND s."userId"=${userId} AND (
          EXISTS (SELECT 1 FROM "emailMessageSyncLabel" p WHERE p."syncId"=s.id)
          OR EXISTS (SELECT 1 FROM "customerMailReplyTask" p WHERE p."sourceSyncId"=s.id)
          OR EXISTS (SELECT 1 FROM "customerMailReplyEvent" p WHERE p."sourceSyncId"=s.id))))) AS blocked`;
		if (!row || row.blocked)
			throw new ConflictException(
				"邮件存在草稿、任务或个人标记，请处理后重新预览",
			);
	}

	async processOne(id: string) {
		if (!(await ownerTransferAvailable(this.db))) return "disabled";
		const [job] = await this.db.$queryRaw<
			Job[]
		>`SELECT * FROM "mailOwnerTransferJob" WHERE id=${id}`;
		if (!job || job.status !== "PENDING") return job?.status ?? "missing";
		let before: Snapshot;
		try {
			await new CustomerOwnerTransferService(this.db).apply(
				job.actorId,
				job.input,
				{
					begin: async (tx) => {
						await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id='workspace' FOR UPDATE`;
						const [cfg] = await tx.$queryRaw<
							{ enabled: boolean; version: number }[]
						>`SELECT * FROM "mailOwnerTransferConfig" WHERE id='workspace' FOR SHARE`;
						if (!cfg?.enabled || cfg.version !== job.generation)
							throw new ConflictException("交接策略已变更，请重新预览");
						const [current] = await tx.$queryRaw<
							Job[]
						>`SELECT * FROM "mailOwnerTransferJob" WHERE id=${id} FOR UPDATE`;
						if (!current || current.status !== "PENDING")
							throw new ConflictException("交接任务状态已变化");
						const role = await requireWorkspaceRole(tx as Db, job.actorId);
						if (job.retain && role !== "owner" && role !== "admin")
							throw new ForbiddenException("保留邮件的管理员权限已变更");
						const ids = job.input.companies.map((c) => c.id).sort();
						await tx.$queryRaw(
							Prisma.sql`SELECT id FROM company WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`,
						);
						await tx.$executeRaw`SELECT set_config('crm.owner_transfer_job', ${id}, true)`;
						const [volume] = await tx.$queryRaw<{ count: bigint }[]>(
							Prisma.sql`SELECT count(*) AS count FROM "emailMessage" m JOIN "emailThread" t ON t.id=m."threadId" WHERE t."companyId" IN (${Prisma.join(ids)}) AND m."deletedAt" IS NULL AND EXISTS (SELECT 1 FROM "emailMessageSync" s WHERE s."messageId"=m.id AND s."mailboxAccountId"=${job.source.sourceAccountId} AND s."userId"=${job.source.actorId} AND s.source<>'crm-distribution' AND s."providerDeletedAt" IS NULL)`,
						);
						if (!volume || Number(volume.count) > 1000)
							throw new ConflictException(
								"每次邮件交接最多 1000 封，请减少所选客户后重新提交；单客户超过上限需单独处理",
							);
						before = await this.snapshot(tx, job.input);
					},
					finish: async (tx) => {
						await this.moveMail(tx, job);
						const after = await this.snapshot(tx, job.input);
						await tx.$executeRaw`UPDATE "mailOwnerTransferJob" SET status='DONE',before=${JSON.stringify(before)}::jsonb,after=${JSON.stringify(after)}::jsonb,attempts=attempts+1,"updatedAt"=CURRENT_TIMESTAMP,reason=NULL WHERE id=${id}`;
						await tx.accessAudit.create({
							data: {
								actorId: job.actorId,
								action: "customer.mail.transfer",
								targetId: id,
								after: {
									retain: job.retain,
									companies: idsOf(job.input),
									targetUserId: job.input.targetUserId,
								},
							},
						});
					},
				},
			);
			return "DONE";
		} catch (error) {
			const conflict =
				error instanceof ConflictException ||
				error instanceof ForbiddenException;
			const reason = conflict
				? error.message
				: "交接暂时失败，将使用原请求重试";
			await this.db
				.$executeRaw`UPDATE "mailOwnerTransferJob" SET status=${conflict ? "CONFLICT" : "PENDING"},reason=${reason},attempts=attempts+1,"nextAttemptAt"=CURRENT_TIMESTAMP+interval '10 seconds',"updatedAt"=CURRENT_TIMESTAMP WHERE id=${id} AND status='PENDING'`;
			return conflict ? "CONFLICT" : "PENDING";
		}
	}

	private async moveMail(tx: Tx, job: Job) {
		const cfg = await tx.mailAutoDistributionConfig.findUnique({
			where: { id: WORKSPACE_ID },
		});
		if (!cfg?.actorId || !cfg.sourceAccountId)
			throw new ConflictException("未配置邮件交接来源");
		const sourceActor = cfg.actorId;
		if (
			stable({
				actorId: cfg.actorId,
				sourceAccountId: cfg.sourceAccountId,
				generation: cfg.generation,
			}) !== stable(job.source)
		)
			throw new ConflictException("交接来源已变更，请重新预览");
		const account = await tx.$queryRaw<
			{ ok: boolean }[]
		>`SELECT true AS ok FROM "mailboxAccount" WHERE id=${cfg.sourceAccountId} AND "userId"=${cfg.actorId} AND enabled`;
		if (!account.length)
			throw new ConflictException("邮件交接来源邮箱已不可用");
		const sourceContext = await new AccessService(tx as Db).requestContext(
			sourceActor,
			"mailSharing.grantMessage",
			true,
		);
		const deliver = async () => {
			for (const company of job.input.companies) {
				if (company.ownerId === job.input.targetUserId) continue;
				const [ambiguous] = await tx.$queryRaw<
					{ found: boolean }[]
				>`SELECT EXISTS (SELECT 1 FROM "emailThread" t WHERE t."companyId"=${company.id} AND (EXISTS (SELECT 1 FROM activity a WHERE a."emailThreadId"=t.id AND a."companyId" IS NOT NULL AND a."companyId"<>t."companyId") OR EXISTS (SELECT 1 FROM contact c WHERE c.id=t."contactId" AND c."companyId" IS DISTINCT FROM t."companyId"))) AS found`;
				if (!ambiguous || ambiguous.found)
					throw new ConflictException("客户邮件关联存在歧义，交接已阻止");
				const sources = await tx.$queryRaw<
					{ messageId: string; sourceCopyId: string }[]
				>`SELECT m.id AS "messageId",s.id AS "sourceCopyId" FROM "emailMessage" m JOIN "emailThread" t ON t.id=m."threadId" JOIN "emailMessageSync" s ON s."messageId"=m.id WHERE t."companyId"=${company.id} AND m."deletedAt" IS NULL AND s."userId"=${cfg.actorId} AND s."mailboxAccountId"=${cfg.sourceAccountId} AND s.source<>'crm-distribution' AND s."providerDeletedAt" IS NULL ORDER BY m.id,s.id`;
				if (new Set(sources.map((s) => s.messageId)).size !== sources.length)
					throw new ConflictException("源邮件副本不唯一");
				if (!job.retain && company.ownerId) {
					await this.dependencies(tx, company.id, company.ownerId);
					const [shared] = await tx.$queryRaw<
						{ found: boolean }[]
					>`SELECT EXISTS (SELECT 1 FROM "customerResourceShare" WHERE "companyId"=${company.id} AND "recipientId"=${company.ownerId} AND kind='MAIL') AS found`;
					if (!shared || shared.found)
						throw new ConflictException("原负责人还有独立邮件共享，请先核对");
					const copies = await tx.$queryRaw<
						{
							copyId: string;
							receiptId: string | null;
							messageId: string;
							sourceCopyId: string | null;
						}[]
					>`SELECT s.id AS "copyId",g."receiptId",s."messageId",g."sourceCopyId" FROM "emailMessageSync" s JOIN "emailMessage" m ON m.id=s."messageId" JOIN "emailThread" t ON t.id=m."threadId" LEFT JOIN "mailOwnerTransferGrant" g ON g."copyId"=s.id AND g."companyId"=t."companyId" AND g."recipientId"=s."userId" AND g."messageId"=m.id WHERE t."companyId"=${company.id} AND s."userId"=${company.ownerId} AND s.source='crm-distribution' ORDER BY s.id`;
					for (const copy of copies) {
						if (
							!copy.receiptId ||
							!sources.some(
								(s) =>
									s.messageId === copy.messageId &&
									s.sourceCopyId === copy.sourceCopyId,
							)
						)
							throw new ConflictException(
								"旧分发缺少可信来源台账，不能自动撤回",
							);
						const deleted = await tx.mailDistribution.deleteMany({
							where: {
								id: copy.receiptId,
								messageId: copy.messageId,
								recipientId: company.ownerId,
								actorId: sourceActor,
							},
						});
						if (deleted.count !== 1)
							throw new ConflictException("旧分发收据已变更");
						const removed =
							await tx.$executeRaw`DELETE FROM "emailMessageSync" WHERE id=${copy.copyId} AND "userId"=${company.ownerId} AND "messageId"=${copy.messageId} AND source='crm-distribution'`;
						if (removed !== 1) throw new ConflictException("旧分发副本已变更");
						await tx.$executeRaw`DELETE FROM "mailOwnerTransferGrant" WHERE "copyId"=${copy.copyId}`;
					}
				}
				for (const source of sources) {
					if (job.input.targetUserId === cfg.actorId) continue;
					const [existing] = await tx.$queryRaw<
						{ found: boolean }[]
					>`SELECT EXISTS(SELECT 1 FROM "emailMessageSync" WHERE "messageId"=${source.messageId} AND "userId"=${job.input.targetUserId}) AS found`;
					if (existing?.found) continue;
					await new MailSharingService(this.db).grantMessageInTransaction(
						tx,
						sourceActor,
						source.messageId,
						[{ userId: job.input.targetUserId, mailboxId: null }],
						true,
						{
							before: async () => {},
							after: async (inner, created) =>
								recordOwnerMailGrant(inner, {
									...created,
									companyId: company.id,
									sourceCopyId: source.sourceCopyId,
									origin: `transfer:${job.id}`,
								}),
						},
					);
				}
				await tx.mailAutoDistributionEvent.updateMany({
					where: { companyId: company.id, status: "PENDING" },
					data: {
						recipientId: job.input.targetUserId,
						nextAttemptAt: new Date(),
					},
				});
			}
		};
		if (sourceContext) await withAccess(sourceContext, deliver);
		else await deliver();
	}

	async processBatch() {
		if (!(await ownerTransferAvailable(this.db))) return [];
		const jobs = await this.db.$queryRaw<
			{ id: string }[]
		>`SELECT id FROM "mailOwnerTransferJob" WHERE status='PENDING' AND "nextAttemptAt"<=CURRENT_TIMESTAMP ORDER BY "createdAt",id LIMIT 10`;
		const results = [];
		for (const job of jobs)
			results.push({ id: job.id, status: await this.processOne(job.id) });
		return results;
	}

	async rollback(actorId: string, id: string) {
		const role = await requireWorkspaceRole(this.db, actorId);
		if (role !== "owner" && role !== "admin")
			throw new ForbiddenException("仅管理员可回退邮件交接");
		return this.db.$transaction(
			async (tx) => {
				await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id='workspace' FOR UPDATE`;
				const freshRole = await requireWorkspaceRole(tx as Db, actorId);
				if (freshRole !== "owner" && freshRole !== "admin")
					throw new ForbiddenException("管理员权限已变更");
				const [job] = await tx.$queryRaw<
					Job[]
				>`SELECT * FROM "mailOwnerTransferJob" WHERE id=${id} FOR UPDATE`;
				if (!job) throw new ConflictException("未找到交接台账");
				if (job.status === "REVERTED") return { status: "already-reverted" };
				if (job.status !== "DONE" || !job.before || !job.after)
					throw new ConflictException("交接尚未完成，不能回退");
				const ids = idsOf(job.input).sort();
				await tx.$queryRaw(
					Prisma.sql`SELECT id FROM company WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`,
				);
				for (const company of job.input.companies) {
					await this.dependencies(tx, company.id, job.input.targetUserId);
					if (company.ownerId)
						await this.dependencies(tx, company.id, company.ownerId);
				}
				for (const grant of job.before.mailOwnerTransferGrant ?? []) {
					const [source] = await tx.$queryRaw<
						{ ok: boolean }[]
					>`SELECT true AS ok FROM "emailMessageSync" s JOIN "emailMessage" m ON m.id=s."messageId" WHERE s.id=${grant.sourceCopyId} AND s."messageId"=${grant.messageId} AND s."providerDeletedAt" IS NULL AND m."deletedAt" IS NULL`;
					if (!source?.ok)
						throw new ConflictException("源邮件已变化，不能恢复旧分发");
				}
				await tx.$executeRaw`SELECT set_config('crm.owner_transfer_job', ${id}, true)`;
				if (stable(await this.snapshot(tx, job.input)) !== stable(job.after))
					throw new ConflictException("交接后数据已变化，精确回退已阻止");
				for (const table of tables) {
					const before = job.before[table],
						after = job.after[table];
					if (!before || !after) throw new ConflictException("回退台账不完整");
					const keys =
						table === "mailPersonalState"
							? ["userId", "messageId"]
							: table === "mailOwnerTransferGrant"
								? ["copyId"]
								: table === "customerFollower"
									? ["companyId", "userId"]
									: ["id"];
					const key = (row: Row) => stable(keys.map((k) => row[k]));
					const where = (row: Row) =>
						Prisma.join(
							keys.map((k) => Prisma.sql`${Prisma.raw(`"${k}"`)}=${row[k]}`),
							" AND ",
						);
					for (const row of after) {
						if (before.some((b) => key(b) === key(row))) continue;
						await tx.$executeRaw(
							Prisma.sql`DELETE FROM ${Prisma.raw(`"${table}"`)} WHERE ${where(row)}`,
						);
					}
					for (const row of before) {
						const previous = after.find((a) => key(a) === key(row));
						if (previous && stable(previous) === stable(row)) continue;
						if (!previous) {
							await tx.$executeRaw(
								Prisma.sql`INSERT INTO ${Prisma.raw(`"${table}"`)} SELECT * FROM jsonb_populate_record(NULL::${Prisma.raw(`"${table}"`)},${JSON.stringify(row)}::jsonb)`,
							);
						} else {
							const columns = Object.keys(row).filter((k) => !keys.includes(k));
							if (columns.some((k) => !/^[A-Za-z][A-Za-z0-9_]*$/.test(k)))
								throw new ConflictException("回退字段无效");
							const sqlColumns = Prisma.join(
								columns.map((k) => Prisma.raw(`"${k}"`)),
							);
							await tx.$executeRaw(
								Prisma.sql`UPDATE ${Prisma.raw(`"${table}"`)} SET (${sqlColumns})=(SELECT ${sqlColumns} FROM jsonb_populate_record(NULL::${Prisma.raw(`"${table}"`)},${JSON.stringify(row)}::jsonb)) WHERE ${where(row)}`,
							);
						}
					}
				}
				for (const company of job.input.companies) {
					await tx.mailAutoDistributionEvent.updateMany({
						where: {
							companyId: company.id,
							status: "PENDING",
							recipientId: job.input.targetUserId,
						},
						data: { recipientId: company.ownerId, nextAttemptAt: new Date() },
					});
					const previous = company.ownerId
						? await tx.user.findUnique({
								where: { id: company.ownerId },
								select: { name: true },
							})
						: null;
					const target = await tx.user.findUnique({
						where: { id: job.input.targetUserId },
						select: { name: true },
					});
					await appendCustomerHistory(tx, {
						companyId: company.id,
						actorId,
						kind: "COMPANY_EDIT",
						changes: [
							{
								field: "owner",
								before: target?.name ?? null,
								after: previous?.name ?? null,
							},
						],
					});
				}
				await tx.$executeRaw`UPDATE "mailOwnerTransferJob" SET status='REVERTED',reason='管理员精确回退',"updatedAt"=CURRENT_TIMESTAMP WHERE id=${id}`;
				await tx.accessAudit.create({
					data: {
						actorId,
						action: "customer.mail.transfer.rollback",
						targetId: id,
						after: { companies: ids },
					},
				});
				return { status: "reverted" };
			},
			{ isolationLevel: "Serializable", timeout: 60000 },
		);
	}
}

function idsOf(input: Input) {
	return input.companies.map((c) => c.id);
}
