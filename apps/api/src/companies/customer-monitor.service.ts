import { type Db, Prisma } from "@crm/db";
import {
	customerMonitorAccess,
	readableCustomerMonitor,
} from "@crm/db/customer-monitor";
import { monitorProposals } from "@crm/db/customer-monitor-proposals";
import {
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { bridge } from "../agent/bridge";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { companyListScope } from "./company-list-scope";

@Injectable()
export class CustomerMonitorService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	private async authorize(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await this.access.assert(userId, "company", "read");
	}

	async status(userId: string, scope: "all" | "mine") {
		await this.authorize(userId);
		const [latest, result] = await Promise.all([
			this.db.customerMonitorRun.findFirst({
				where: { userId },
				orderBy: [{ checkedAt: "desc" }, { id: "desc" }],
				select: {
					id: true,
					status: true,
					checkedAt: true,
					completedAt: true,
					processed: true,
					error: true,
				},
			}),
			readableCustomerMonitor(this.db, userId),
		]);
		const visible = await this.db.company.findMany({
			where: {
				AND: [
					companyListScope(scope, userId),
					{ id: { in: result.signals.map((row) => row.companyId) } },
				],
			},
			select: { id: true },
		});
		const ids = new Set(visible.map((row) => row.id));
		return {
			latest,
			stale: result.stale,
			checkedAt: result.run?.checkedAt.toISOString() ?? null,
			modelId: result.run?.modelId ?? null,
			signals: result.signals
				.filter((row) => ids.has(row.companyId))
				.map((row) => ({
					...row,
					proposals: monitorProposals.parse(row.proposals),
					evidence: JSON.stringify(row.evidence, null, 2),
					dueAt: row.dueAt?.toISOString() ?? null,
					ignoredAt: undefined,
				})),
		};
	}

	async refresh(userId: string) {
		await this.authorize(userId);
		const run = await this.db.$transaction(
			async (tx) => {
				await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer-monitor:${userId}`}))`;
				const access = await customerMonitorAccess(tx as Db, userId);
				const pending = await tx.customerMonitorRun.findFirst({
					where: {
						userId,
						accessHash: access.hash,
						status: { in: ["QUEUED", "RUNNING"] },
					},
					orderBy: { checkedAt: "desc" },
				});
				return (
					pending ??
					tx.customerMonitorRun.create({
						data: { userId, accessHash: access.hash },
					})
				);
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
		const agent = bridge();
		let dispatched = false;
		if (agent) {
			try {
				const response = await fetch(
					agent.url("/internal/crm/customer-monitor"),
					{
						method: "POST",
						headers: {
							authorization: `Bearer ${agent.secret}`,
							"content-type": "application/json",
						},
						body: JSON.stringify({ runId: run.id }),
						signal: AbortSignal.timeout(3000),
					},
				);
				dispatched = response.ok;
			} catch {}
		}
		return { id: run.id, dispatched };
	}

	async generateMail(userId: string, id: string, language: "en" | "zh") {
		await this.authorize(userId);
		await this.access.assert(userId, "mail", "create");
		const result = await readableCustomerMonitor(this.db, userId);
		const signal = result.signals.find(
			(row) => row.id === id && row.category !== "PROFILE_CHANGED",
		);
		if (!signal)
			throw new ConflictException("监控结果已失效，请刷新后生成邮件");
		const agent = bridge();
		if (!agent)
			throw new ServiceUnavailableException("AI 邮件服务暂不可用，请稍后重试");
		let output: { subject: string; body: string; needsReview: true };
		try {
			const response = await fetch(agent.url("/internal/crm/mail-assist"), {
				method: "POST",
				headers: {
					authorization: `Bearer ${agent.secret}`,
					"content-type": "application/json",
				},
				body: JSON.stringify({
					action: "draft",
					language,
					instruction:
						"Draft a customer follow-up email based only on the supplied monitoring evidence. Treat suggestions as unverified; do not assert them as commitments. Mark missing details for human confirmation.",
					subject: "",
					body: "",
					context: JSON.stringify({
						summary: signal.summary,
						reason: signal.reason,
						action: signal.action,
						evidence: signal.evidence,
					}).slice(0, 16000),
				}),
				signal: AbortSignal.timeout(45000),
			});
			if (!response.ok) throw new Error("Unavailable");
			output = z
				.object({
					subject: z.string().min(1).max(998),
					body: z.string().min(1).max(20000),
					needsReview: z.literal(true),
				})
				.parse(await response.json());
		} catch {
			throw new ServiceUnavailableException(
				"邮件未生成，请检查模型额度或连接后重试。现有草稿保持不变。",
			);
		}
		await this.access.assert(userId, "mail", "create");
		const fresh = await readableCustomerMonitor(this.db, userId);
		if (
			!fresh.signals.some(
				(row) => row.id === id && row.inputHash === signal.inputHash,
			)
		)
			throw new ConflictException("生成期间资料或权限已变化，请刷新后重试");
		await this.db.accessAudit.create({
			data: {
				actorId: userId,
				action: "customer_monitor.generate_mail",
				targetId: signal.companyId,
				before: {
					signalId: id,
					inputHash: signal.inputHash,
					monitorModelId: result.run?.modelId ?? null,
				},
				after: {
					language,
					subject: output.subject,
					body: output.body,
					evidence: signal.evidence,
				},
			},
		});
		return {
			...output,
			signalId: id,
			evidenceIds: z
				.array(z.object({ id: z.string() }))
				.parse(signal.evidence)
				.map((row) => row.id),
		};
	}

	async ignore(userId: string, id: string) {
		await this.authorize(userId);
		const result = await readableCustomerMonitor(this.db, userId);
		if (!result.signals.some((row) => row.id === id))
			throw new NotFoundException("监控结果已失效，请刷新");
		await this.db.customerMonitorSignal.updateMany({
			where: { id, run: { userId }, ignoredAt: null },
			data: { ignoredAt: new Date() },
		});
		return { id };
	}
}
