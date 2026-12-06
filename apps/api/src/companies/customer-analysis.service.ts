import { createHash } from "node:crypto";
import type { Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	type AnalysisEvidence,
	customerAnalysisInput,
	parseAnalysisReport,
} from "@crm/db/customer-analysis";
import { readableMailMessages } from "@crm/db/mail-access";
import { readWorkspaceAiEnabled } from "@crm/db/settings";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { authenticatedAccessContext } from "../access/authenticated-access-context";
import { bridge } from "../agent/bridge";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { workbenchSalesOrderScope } from "../deals/sales-order-scope";
import { personalMailWhere } from "../mail/mail-personal-state";

type Input = z.infer<typeof customerAnalysisInput>;
const day = 86400000;
const mailLimit = 96;

@Injectable()
export class CustomerAnalysisService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async material(userId: string, input: Input, until: Date) {
		await requireWorkspaceRole(this.db, userId);
		const access = new AccessService(this.db);
		const effective = await access.assert(userId, "company", "read");
		const ctx = await authenticatedAccessContext(
			this.db,
			access,
			userId,
			"companies.byId",
			false,
		);
		const from = new Date(until.getTime() - 180 * day);
		const range = { gte: from, lte: until };
		return withAccess(ctx, async () => {
			const company = await this.db.company.findFirst({
				where: {
					id: input.id,
					poolState: "PRIVATE",
					AND: [await access.scope(userId, "company")],
				},
				select: { id: true },
			});
			if (!company) throw new NotFoundException("Customer unavailable");
			const companyId = company.id;
			const where: Prisma.EmailMessageWhereInput = {
				sentAt: range,
				deletedAt: null,
				thread: {
					OR: [
						{ companyId },
						{
							companyId: null,
							contact: {
								is: { companyId, AND: [await access.scope(userId, "contact")] },
							},
						},
					],
				},
				AND: [
					readableMailMessages(userId),
					personalMailWhere(userId, "active"),
				],
			};
			const canMail =
				!effective.enabled ||
				grantScopes(effective.grants, "mail", "read").length > 0;
			const orderScope = effective.enabled
				? workbenchSalesOrderScope(effective.grants, userId, false)
				: {};
			const [times, messages, activities, deals, orders, quotes] =
				await Promise.all([
					canMail
						? this.db.emailMessage.findMany({ where, select: { sentAt: true } })
						: [],
					canMail
						? this.db.emailMessage.findMany({
								where,
								select: {
									id: true,
									threadId: true,
									subject: true,
									body: true,
									snippet: true,
									sentAt: true,
									direction: true,
									syncs: {
										where: { userId },
										select: { direction: true },
										take: 1,
									},
								},
								orderBy: [{ sentAt: "desc" }, { id: "asc" }],
								take: mailLimit,
							})
						: [],
					this.db.activity.findMany({
						where: {
							companyId,
							emailThreadId: null,
							type: { in: ["NOTE", "CALL", "MEETING"] },
							AND: [await access.scope(userId, "followup")],
							OR: [
								{ occurredAt: range },
								{ occurredAt: null, createdAt: range },
							],
						},
						select: {
							id: true,
							type: true,
							subject: true,
							body: true,
							occurredAt: true,
							createdAt: true,
						},
						orderBy: [{ createdAt: "desc" }, { id: "asc" }],
						take: 16,
					}),
					this.db.deal.findMany({
						where: { companyId, createdAt: { lte: until } },
						select: {
							id: true,
							name: true,
							stage: true,
							amount: true,
							currency: true,
							updatedAt: true,
						},
						orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
						take: 12,
					}),
					this.db.salesOrder.findMany({
						where: {
							companyId,
							legacySource: null,
							createdAt: { lte: until },
							AND: [orderScope],
						},
						select: {
							id: true,
							orderNumber: true,
							status: true,
							totalAmount: true,
							currency: true,
							createdAt: true,
						},
						orderBy: [{ createdAt: "desc" }, { id: "asc" }],
						take: 12,
					}),
					this.db.quotation.findMany({
						where: { companyId, createdAt: { lte: until } },
						select: {
							id: true,
							quoteNumber: true,
							status: true,
							total: true,
							currency: true,
							version: true,
							createdAt: true,
						},
						orderBy: [{ createdAt: "desc" }, { id: "asc" }],
						take: 8,
					}),
				]);
			const payments = orders.length
				? await this.db.payment.findMany({
						where: {
							orderId: { in: orders.map((o) => o.id) },
							receivedAt: { not: null, lte: until },
						},
						select: { orderId: true, amount: true, receivedAt: true },
						orderBy: [{ receivedAt: "desc" }, { id: "asc" }],
						take: 16,
					})
				: [];
			const evidence: AnalysisEvidence[] = [];
			function add(
				kind: AnalysisEvidence["kind"],
				id: string,
				label: string,
				date: Date,
				detail: string,
				threadId?: string,
			) {
				evidence.push({
					kind,
					id,
					label: label.slice(0, 300),
					date: date.toISOString(),
					detail: detail.slice(0, 1800),
					threadId,
				});
			}
			for (const m of messages)
				add(
					"mail",
					m.id,
					m.subject ?? "",
					m.sentAt,
					(m.syncs[0]?.direction ?? m.direction) +
						"\n" +
						(m.body?.trim() || m.snippet || ""),
					m.threadId,
				);
			for (const a of activities)
				add(
					"followup",
					a.id,
					a.subject ?? a.type,
					a.occurredAt ?? a.createdAt,
					a.body ?? "",
				);
			for (const d of deals)
				add(
					"deal",
					d.id,
					d.name,
					d.updatedAt,
					[d.stage, d.amount?.toString(), d.currency].filter(Boolean).join(" "),
				);
			for (const q of quotes)
				add(
					"quote",
					q.id,
					q.quoteNumber,
					q.createdAt,
					[q.status, q.total.toString(), q.currency, `v${q.version}`].join(" "),
				);
			for (const o of orders)
				add(
					"order",
					o.id,
					o.orderNumber,
					o.createdAt,
					[o.status, o.totalAmount.toString(), o.currency].join(" "),
				);
			for (const p of payments) {
				const order = orders.find((o) => o.id === p.orderId);
				if (order && p.receivedAt)
					add(
						"payment",
						order.id,
						order.orderNumber,
						p.receivedAt,
						[p.amount.toString(), order.currency].join(" "),
					);
			}
			return {
				language: input.language,
				from: from.toISOString(),
				until: until.toISOString(),
				mailCount: times.length,
				activeDays: new Set(
					times.map((t) => t.sentAt.toISOString().slice(0, 10)),
				).size,
				evidence,
			};
		});
	}

	private hash(
		material: Awaited<ReturnType<CustomerAnalysisService["material"]>>,
	) {
		return createHash("sha256").update(JSON.stringify(material)).digest("hex");
	}

	async read(userId: string, input: Input) {
		await requireWorkspaceRole(this.db, userId);
		const key = { userId, companyId: input.id, language: input.language };
		const row = await this.db.customerAnalysisReport.findUnique({
			where: { userId_companyId_language: key },
		});
		if (!row) return null;
		const material = await this.material(userId, input, row.generatedAt);
		if (this.hash(material) !== row.sourceHash) return null;
		return {
			report: parseAnalysisReport(row.report, material.evidence.length),
			updatedAt: row.generatedAt.toISOString(),
			from: material.from,
			mailCount: material.mailCount,
			activeDays: material.activeDays,
			sources: material.evidence.map(
				({ kind, id, label, date, threadId, detail }, index) => ({
					source: index + 1,
					kind,
					id,
					label,
					date,
					threadId,
					followupText: kind === "followup" ? detail : null,
					transaction: ["deal", "quote", "order", "payment"].includes(kind)
						? detail
						: null,
				}),
			),
		};
	}

	async generate(userId: string, input: Input) {
		const generatedAt = new Date();
		const material = await this.material(userId, input, generatedAt);
		if (!material.evidence.length)
			throw new BadRequestException("NO_ANALYSIS_EVIDENCE");
		const agent = bridge();
		if (!agent || !(await readWorkspaceAiEnabled(this.db)))
			throw new ServiceUnavailableException("AI_UNAVAILABLE");
		const sourceHash = this.hash(material);
		let report: ReturnType<typeof parseAnalysisReport>;
		try {
			const response = await fetch(
				agent.url("/internal/crm/customer-analysis"),
				{
					method: "POST",
					headers: {
						authorization: `Bearer ${agent.secret}`,
						"content-type": "application/json",
					},
					body: JSON.stringify(material),
					signal: AbortSignal.timeout(340000),
				},
			);
			if (!response.ok) throw new Error("Customer analysis request failed");
			report = parseAnalysisReport(
				await response.json(),
				material.evidence.length,
			);
		} catch {
			throw new ServiceUnavailableException("AI_UNAVAILABLE");
		}
		if (
			this.hash(await this.material(userId, input, generatedAt)) !== sourceHash
		)
			throw new ConflictException("ANALYSIS_SOURCES_CHANGED");
		await this.db
			.$executeRaw`INSERT INTO "customerAnalysisReport" ("userId","companyId","language","sourceHash","report","generatedAt")
      VALUES (${userId},${input.id},${input.language},${sourceHash},${JSON.stringify(report)}::jsonb,${generatedAt})
      ON CONFLICT ("userId","companyId","language") DO UPDATE SET "sourceHash"=EXCLUDED."sourceHash","report"=EXCLUDED."report","generatedAt"=EXCLUDED."generatedAt"
      WHERE "customerAnalysisReport"."generatedAt" < EXCLUDED."generatedAt"`;
		return { saved: true };
	}
}
