import { createHash } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import { readWorkspaceAiEnabled } from "@crm/db/settings";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { personalMailWhere } from "../mail/mail-personal-state";
import { bridge } from "./bridge";

export const salesAnalysisInput = z.object({
	messageId: z.string().min(1).max(100),
	kind: z.enum(["analysis", "guide"]),
	requestId: z.string().uuid().optional(),
});
const messageSelect = {
	id: true,
	fromEmail: true,
	fromName: true,
	recipients: true,
	subject: true,
	body: true,
	bodyHtml: true,
	sentAt: true,
} as const;
type SourceMessage = Prisma.EmailMessageGetPayload<{
	select: typeof messageSelect;
}>;
export const salesSourceVersion = (value: unknown) =>
	createHash("sha256").update(JSON.stringify(value)).digest("hex");
const versionsSchema = z.array(
	z.object({ id: z.string(), version: z.string() }),
);

@Injectable()
export class MailSalesAnalysisService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	private async authorize(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await this.access.assert(userId, "mail", "read");
	}

	private scope(userId: string): Prisma.EmailMessageWhereInput {
		return {
			AND: [readableMailMessages(userId), personalMailWhere(userId, "active")],
		};
	}

	private async source(messageId: string, userId: string) {
		await this.authorize(userId);
		const message = await this.db.emailMessage.findFirst({
			where: { AND: [this.scope(userId), { id: messageId }] },
			select: {
				...messageSelect,
				direction: true,
				syncs: { where: { userId }, select: { direction: true }, take: 1 },
			},
		});
		if (!message) throw new NotFoundException("邮件已删除或无权读取。");
		const direction = message.syncs[0]?.direction ?? message.direction;
		const recipients = z
			.array(z.object({ email: z.string(), kind: z.string().optional() }))
			.safeParse(message.recipients);
		const email = (
			direction === "OUTBOUND" && recipients.success
				? recipients.data.find((entry) => entry.kind === "to")?.email
				: message.fromEmail
		)
			?.trim()
			.toLowerCase();
		if (!email) throw new NotFoundException("没有可分析的往来对象。");
		const messages = await this.db.emailMessage.findMany({
			where: {
				AND: [
					this.scope(userId),
					{
						OR: [
							{ fromEmail: { equals: email, mode: "insensitive" } },
							{ recipients: { array_contains: [{ email }] } },
						],
					},
				],
			},
			select: messageSelect,
			orderBy: [{ sentAt: "desc" }, { id: "desc" }],
			take: 20,
		});
		if (!messages.length) throw new NotFoundException("没有可分析的往来邮件。");
		const versions = messages.map((entry) => ({
			id: entry.id,
			version: salesSourceVersion(entry),
		}));
		return {
			email,
			messages,
			versions,
			hash: salesSourceVersion({ version: 1, versions }),
		};
	}

	private async sourcesVisible(userId: string, versions: unknown) {
		const parsed = versionsSchema.safeParse(versions);
		if (!parsed.success || !parsed.data.length) return false;
		const rows = await this.db.emailMessage.findMany({
			where: {
				AND: [
					this.scope(userId),
					{ id: { in: parsed.data.map((item) => item.id) } },
				],
			},
			select: messageSelect,
		});
		const current = new Map(
			rows.map((row) => [row.id, salesSourceVersion(row)]),
		);
		return parsed.data.every((item) => current.get(item.id) === item.version);
	}

	private async history(
		userId: string,
		email: string,
		kind: string,
		sourceHash: string,
	) {
		await this.authorize(userId);
		const records = await this.db.mailSalesAnalysis.findMany({
			where: { userId, email, kind },
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			take: 20,
		});
		const visible = await Promise.all(
			records.map(async (entry) =>
				(await this.sourcesVisible(userId, entry.sourceVersions))
					? {
							id: entry.id,
							status: entry.status,
							body: entry.status === "succeeded" ? entry.body : null,
							error: entry.error,
							createdAt: entry.createdAt.toISOString(),
							completedAt: entry.completedAt?.toISOString() ?? null,
							sourceCount: entry.sourceIds.length,
							current: entry.sourceHash === sourceHash,
						}
					: null,
			),
		);
		return {
			email,
			records: visible.filter((entry) => entry !== null),
			generatedId: null as string | null,
		};
	}

	async ensure(input: z.infer<typeof salesAnalysisInput>, userId: string) {
		const source = await this.source(input.messageId, userId);
		if (!(await readWorkspaceAiEnabled(this.db)))
			return this.history(userId, source.email, input.kind, source.hash);
		const slotKey = salesSourceVersion([userId, source.email, input.kind]);
		await this.db.mailSalesAnalysis.updateMany({
			where: {
				userId,
				slotKey,
				status: "pending",
				leaseUntil: { lte: new Date() },
			},
			data: {
				status: "failed",
				slotKey: null,
				error: "上次分析已中断，请重试。",
				completedAt: new Date(),
			},
		});
		const pending = await this.db.mailSalesAnalysis.findFirst({
			where: { userId, slotKey, status: "pending" },
		});
		if (pending)
			return this.history(userId, source.email, input.kind, source.hash);
		const existing = await this.db.mailSalesAnalysis.findFirst({
			where: {
				userId,
				email: source.email,
				kind: input.kind,
				sourceHash: source.hash,
			},
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
		});
		if (!input.requestId && existing)
			return this.history(userId, source.email, input.kind, source.hash);
		const requestKey = salesSourceVersion([
			slotKey,
			input.requestId ?? source.hash,
		]);
		if (
			await this.db.mailSalesAnalysis.findUnique({
				where: { requestKey },
				select: { id: true },
			})
		)
			return this.history(userId, source.email, input.kind, source.hash);
		let record: { id: string };
		try {
			record = await this.db.mailSalesAnalysis.create({
				data: {
					userId,
					email: source.email,
					kind: input.kind,
					sourceHash: source.hash,
					sourceIds: source.messages.map((entry) => entry.id),
					sourceVersions: source.versions,
					requestKey,
					slotKey,
					leaseUntil: new Date(Date.now() + 120000),
				},
			});
		} catch (error) {
			if (
				!(error instanceof Prisma.PrismaClientKnownRequestError) ||
				error.code !== "P2002"
			)
				throw error;
			return this.history(userId, source.email, input.kind, source.hash);
		}
		try {
			const body = await this.generate(input.kind, source.messages);
			await this.authorize(userId);
			if (!(await this.sourcesVisible(userId, source.versions)))
				throw new Error("Sources changed");
			await this.db.mailSalesAnalysis.updateMany({
				where: {
					id: record.id,
					userId,
					status: "pending",
					slotKey,
					leaseUntil: { gt: new Date() },
				},
				data: {
					status: "succeeded",
					body,
					slotKey: null,
					completedAt: new Date(),
				},
			});
		} catch {
			await this.db.mailSalesAnalysis.updateMany({
				where: { id: record.id, userId, status: "pending", slotKey },
				data: {
					status: "failed",
					slotKey: null,
					error:
						"分析暂不可用，或来源邮件权限／内容发生变化。已保存的历史不会被覆盖。",
					completedAt: new Date(),
				},
			});
		}
		return {
			...(await this.history(userId, source.email, input.kind, source.hash)),
			generatedId: record.id,
		};
	}

	protected async generate(
		kind: "analysis" | "guide",
		messages: SourceMessage[],
	) {
		const agent = bridge();
		if (!agent) throw new Error("Agent unavailable");
		const response = await fetch(
			agent.url("/internal/crm/mail-sales-analysis"),
			{
				method: "POST",
				headers: {
					authorization: `Bearer ${agent.secret}`,
					"content-type": "application/json",
				},
				body: JSON.stringify({
					kind,
					messages: messages.map((message) => ({
						subject: message.subject ?? "",
						from: message.fromEmail,
						sentAt: message.sentAt.toISOString(),
						body: message.body?.trim() ? message.body.slice(0, 6000) : "",
						html: message.body?.trim()
							? undefined
							: message.bodyHtml?.slice(0, 18000),
					})),
				}),
				signal: AbortSignal.timeout(75000),
			},
		);
		if (!response.ok) throw new Error("Agent unavailable");
		return z
			.object({ body: z.string().min(1).max(12000) })
			.parse(await response.json()).body;
	}
}
