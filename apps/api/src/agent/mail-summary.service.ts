import { randomUUID } from "node:crypto";
import type { Db } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import {
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { MailAssistService } from "./mail-assist.service";

export const mailSummaryKey = z.object({ messageId: z.string().min(1) });
const command = mailSummaryKey.extend({
	revision: z.number().int().nonnegative(),
});
export const saveMailSummaryInput = z.discriminatedUnion("action", [
	command.extend({ action: z.literal("initial") }),
	command.extend({ action: z.literal("regenerate") }),
	command.extend({
		action: z.literal("ask"),
		question: z.string().trim().min(1).max(1200),
	}),
]);
const resultSchema = z.object({
	body: z.string(),
	summary: z
		.object({
			message: z.string(),
			quoted: z.string(),
			nextActions: z.string(),
		})
		.optional(),
});
const followUpsSchema = z.array(
	z.object({ id: z.string(), question: z.string(), answer: z.string() }),
);

@Injectable()
export class MailSummaryService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
		@Inject(MailAssistService) private readonly assist: MailAssistService,
	) {}

	private async authorize(messageId: string, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await this.access.assert(userId, "mail", "read");
		const message = await this.db.emailMessage.findFirst({
			where: { AND: [ownMailMessages(userId), { id: messageId }] },
			select: { id: true },
		});
		if (!message) throw new NotFoundException("邮件已删除或无权读取。");
	}

	async history(messageId: string, userId: string) {
		await this.authorize(messageId, userId);
		const row = await this.db.mailSummary.findUnique({
			where: { userId_messageId: { userId, messageId } },
		});
		return {
			result: row?.result == null ? null : resultSchema.parse(row.result),
			followUps: followUpsSchema.parse(row?.followUps ?? []),
			revision: row?.revision ?? 0,
			pending: !!row?.leaseUntil && row.leaseUntil.getTime() > Date.now(),
		};
	}

	async save(input: z.infer<typeof saveMailSummaryInput>, userId: string) {
		const { messageId, revision } = input;
		const key = { userId, messageId };
		const state = await this.history(messageId, userId);
		if (input.action === "initial") {
			if (state.result || state.pending) return state;
			await this.db.mailSummary.createMany({
				data: [key],
				skipDuplicates: true,
			});
		} else if (!state.result) {
			throw new ConflictException("请先生成邮件总结。");
		}
		if (revision !== state.revision)
			throw new ConflictException("总结已更新，请查看最新记录后重试。");
		const leaseToken = randomUUID();
		const claim = await this.db.mailSummary.updateMany({
			where: {
				...key,
				revision,
				OR: [{ leaseUntil: null }, { leaseUntil: { lte: new Date() } }],
			},
			data: { leaseToken, leaseUntil: new Date(Date.now() + 90000) },
		});
		if (!claim.count) {
			if (input.action === "initial") return this.history(messageId, userId);
			throw new ConflictException(
				"这封邮件的总结正在更新或已更改，请查看最新记录后重试。",
			);
		}
		try {
			const result = await this.assist.read(
				{
					messageId,
					action: "summarize",
					language: "zh",
					...(input.action === "ask" && {
						question: input.question,
						history: state.followUps.slice(-6).map(({ question, answer }) => ({
							question,
							answer: answer.slice(0, 3000),
						})),
					}),
				},
				userId,
			);
			await this.authorize(messageId, userId);
			const saved = await this.db.mailSummary.updateMany({
				where: { ...key, leaseToken },
				data: {
					...(input.action === "ask"
						? {
								followUps: [
									...state.followUps,
									{
										id: leaseToken,
										question: input.question,
										answer: result.body,
									},
								],
							}
						: { result: resultSchema.parse(result) }),
					revision: { increment: 1 },
					leaseToken: null,
					leaseUntil: null,
				},
			});
			if (!saved.count)
				throw new ConflictException("本次请求已过期，请查看最新记录。");
		} catch (error) {
			await this.db.mailSummary.updateMany({
				where: { ...key, leaseToken },
				data: { leaseToken: null, leaseUntil: null },
			});
			throw error;
		}
		return this.history(messageId, userId);
	}
}
