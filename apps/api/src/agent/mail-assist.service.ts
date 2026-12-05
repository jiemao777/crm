import { type Db } from "@crm/db";
import { crmAdviceSchema, crmSetupSchema } from "@crm/db/crm-assistant";
import { ownMailMessages } from "@crm/db/mail-access";
import { mailDocumentText, readMailDocument } from "@crm/db/mail-content";
import { MAIL_TRANSLATION_CODES } from "@crm/db/mail-translation";
import { readWorkspaceAiEnabled, SETTINGS_ID } from "@crm/db/settings";
import {
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { contentVersion } from "../google/email-draft.service";
import { bridge } from "./bridge";

export const mailAssistInput = z.object({
	draftId: z.string().min(1),
	expectedContentVersion: z.string().regex(/^[a-f0-9]{64}$/),
	action: z.enum(["draft", "reply", "polish", "translate"]),
	instruction: z.string().trim().max(2000).default(""),
	language: z.enum(["en", "zh"]).default("en"),
});
export const mailReadAssistInput = z
	.object({
		messageId: z.string().min(1),
		subordinateId: z.string().min(1).optional(),
		action: z.enum(["summarize", "translate"]),
		language: z.enum(MAIL_TRANSLATION_CODES).default("zh"),
		question: z.string().trim().max(1200).optional(),
		history: z
			.array(
				z.object({
					question: z.string().max(1200),
					answer: z.string().max(3000),
				}),
			)
			.max(6)
			.optional(),
	})
	.superRefine((input, context) => {
		if (
			input.action === "translate" &&
			(input.question || input.history?.length)
		)
			context.addIssue({
				code: "custom",
				message: "Translation does not accept summary questions.",
			});
	});
const resultSchema = z.object({
	subject: z.string().max(998),
	body: z.string().max(240000),
	html: z.string().max(1000000).optional(),
	summary: z
		.object({
			message: z.string().max(6000),
			quoted: z.string().max(6000),
			nextActions: z.string().max(6000),
		})
		.optional(),
	needsReview: z.literal(true),
	advice: crmAdviceSchema.optional(),
	setup: crmSetupSchema.optional(),
});

@Injectable()
export class MailAssistService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	private async translationMode() {
		return this.db.appSetting.findUnique({
			where: { id: SETTINGS_ID },
			select: { mailTranslationMode: true },
		});
	}
	async read(input: z.infer<typeof mailReadAssistInput>, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		if (input.subordinateId)
			await this.access.assertSubordinateMailbox(
				userId,
				input.subordinateId,
				"read",
			);
		const message = await this.db.emailMessage.findFirst({
			where: {
				AND: [
					ownMailMessages(input.subordinateId ?? userId),
					{ id: input.messageId },
				],
			},
			select: { subject: true, body: true, bodyHtml: true },
		});
		if (!message) throw new NotFoundException("Message not found.");
		if (input.action === "translate") {
			const setting = await this.translationMode();
			const mode = setting?.mailTranslationMode ?? "browser";
			if (mode === "machine")
				throw new ServiceUnavailableException(
					"机器翻译服务尚未接入，请管理员切换翻译方式。",
				);
			if (mode !== "ai")
				throw new ConflictException(
					"当前由浏览器负责翻译，请使用浏览器翻译页面。",
				);
		}
		const agent = bridge();
		if (!agent)
			throw new ServiceUnavailableException("请先在设置中配置 AI 服务。");
		if (!message.body?.trim() && !message.bodyHtml?.trim())
			throw new ConflictException("邮件没有可处理的文本正文。");
		if (
			(message.body?.length ?? 0) > 60000 ||
			(message.bodyHtml?.length ?? 0) > 500000
		)
			throw new ConflictException("邮件正文过长，暂不支持完整总结或翻译。");
		try {
			const response = await fetch(agent.url("/internal/crm/mail-assist"), {
				method: "POST",
				headers: {
					authorization: `Bearer ${agent.secret}`,
					"content-type": "application/json",
				},
				body: JSON.stringify({
					...input,
					action:
						input.action === "translate" ? "translate-message" : input.action,
					instruction:
						input.action === "summarize" ? (input.question ?? "") : "",
					subject: message.subject ?? "",
					body: message.body ?? "",
					html: message.bodyHtml ?? undefined,
					context:
						input.action === "summarize"
							? JSON.stringify(input.history ?? [])
							: "",
				}),
				signal: AbortSignal.timeout(
					input.action === "translate" ? 180000 : 65000,
				),
			});
			if (!response.ok) throw new Error("Agent unavailable");
			const result = resultSchema.parse(await response.json());
			if (input.subordinateId)
				await this.access.assertSubordinateMailbox(
					userId,
					input.subordinateId,
					"read",
				);
			return result;
		} catch {
			throw new ServiceUnavailableException(
				"AI 服务暂不可用，请稍后重试。邮件原文未更改。",
			);
		}
	}
	async available(): Promise<boolean> {
		const agent = bridge();
		if (!agent) return false;
		try {
			if (!(await readWorkspaceAiEnabled(this.db))) return false;
			const response = await fetch(
				agent.url("/internal/crm/mail-assist-status"),
				{
					headers: { authorization: `Bearer ${agent.secret}` },
					signal: AbortSignal.timeout(3000),
				},
			);
			const status = z
				.object({ available: z.boolean() })
				.safeParse(await response.json());
			return response.ok && status.success && status.data.available;
		} catch {
			return false;
		}
	}
	async generate(input: z.infer<typeof mailAssistInput>, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const draft = await this.db.emailDraft.findFirst({
			where: { id: input.draftId, userId, status: { in: ["DRAFT", "FAILED"] } },
			include: { attachments: true },
		});
		if (!draft) throw new NotFoundException("Draft not found.");
		if (contentVersion(draft) !== input.expectedContentVersion)
			throw new ConflictException(
				"The draft changed. Save it and request a new suggestion.",
			);
		const draftBody = (
			draft.editorDocument
				? mailDocumentText({
						...readMailDocument(draft.editorDocument),
						content: readMailDocument(draft.editorDocument).content.filter(
							(node) => node.type !== "signature" && node.type !== "blockquote",
						),
					})
				: draft.body
		).slice(0, 12000);
		if (input.action === "translate") {
			const setting = await this.translationMode();
			const mode = setting?.mailTranslationMode ?? "browser";
			if (mode === "machine")
				throw new ServiceUnavailableException(
					"机器翻译服务尚未接入，请管理员切换翻译方式。",
				);
			if (mode !== "ai") throw new ConflictException("当前由浏览器负责翻译。");
		}
		const messages =
			draft.threadId || draft.originMessageId
				? await this.db.emailMessage.findMany({
						where: {
							...ownMailMessages(userId),
							...(draft.originMessageId
								? { id: draft.originMessageId }
								: { threadId: draft.threadId ?? undefined }),
						},
						orderBy: { sentAt: "desc" },
						take: 5,
						select: { subject: true, body: true, direction: true },
					})
				: [];
		return this.preview({
			action: input.action,
			instruction: input.instruction,
			language: input.language,
			subject: draft.subject,
			body: draftBody,
			context: messages
				.map(
					(message) =>
						`${message.direction}: ${message.subject ?? ""}\n${message.body?.slice(0, 4000) ?? ""}`,
				)
				.join("\n\n")
				.slice(0, 16000),
		});
	}

	async preview(input: {
		action:
			| z.infer<typeof mailAssistInput>["action"]
			| "followup"
			| "advice"
			| "settings"
			| "mail";
		instruction: string;
		language: "en" | "zh";
		subject: string;
		body: string;
		context: string;
		usageUserId?: string;
	}) {
		const agent = bridge();
		if (!agent)
			throw new ServiceUnavailableException(
				"AI mail assistance is unavailable. Configure the Agent connection in Settings.",
			);
		try {
			const response = await fetch(agent.url("/internal/crm/mail-assist"), {
				method: "POST",
				headers: {
					authorization: `Bearer ${agent.secret}`,
					"content-type": "application/json",
				},
				body: JSON.stringify(input),
				signal: AbortSignal.timeout(
					input.action === "advice" ||
						(input.action === "reply" && input.usageUserId) ||
						(input.action === "mail" && !input.instruction.trim())
						? 85000
						: 45000,
				),
			});
			if (!response.ok) throw new Error("Agent unavailable");
			return resultSchema.parse(await response.json());
		} catch {
			throw new ServiceUnavailableException(
				"AI mail assistance did not complete. Your draft is unchanged; try again later.",
			);
		}
	}
}
