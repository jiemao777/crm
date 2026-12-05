import { type Db, Prisma } from "@crm/db";
import { CRM_AI_TASKS, type crmAdviceSchema } from "@crm/db/crm-assistant";
import { ownMailMessages } from "@crm/db/mail-access";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { authenticatedAccessContext } from "../access/authenticated-access-context";
import { ActivitiesService } from "../activities/activities.service";
import { MailAssistService } from "../agent/mail-assist.service";
import { CompaniesService } from "../companies/companies.service";
import { InjectDatabase } from "../database/database.constants";
import { ConversationService } from "./conversation.service";
import { draftRecipientInput } from "./google.contracts";
import { stripHtml } from "./mime";

const recordId = z.string().trim().min(1).max(100);
export const assistantContextInput = z.object({
	task: z.enum(["reply", "followup", "advice", "mail"]),
	source: z.discriminatedUnion("kind", [
		z.object({ kind: z.literal("company"), companyId: recordId }),
		z.object({
			kind: z.literal("mail"),
			threadId: recordId,
			messageId: recordId.optional(),
			mailboxAccountId: recordId.optional(),
		}),
	]),
});
export const assistantDraftInput = assistantContextInput.extend({
	instruction: z.string().trim().max(2000),
	language: z.enum(["en", "zh"]),
	expectedMessageId: recordId.nullable(),
	expectedCompanyId: recordId.nullable(),
});
export const assistantPolishInput = z.object({
	text: z.string().trim().min(1).max(12000),
});

type Selection = z.infer<typeof assistantContextInput>;
type Thread = Awaited<ReturnType<ConversationService["thread"]>>;
type CustomerAdviceProfile = Pick<
	Awaited<ReturnType<CompaniesService["byId"]>>,
	"id" | "name" | "description" | "productInterest"
>;

const greetingOnly =
	/^(?:(?:hi|hello|dear)\s+[^,.!?\r\n]{1,80}|[^，。！？\r\n]{0,40}(?:您好|你好))[,:!，：！\s]*$/iu;

export type AssistantUsage = {
	groups: Array<{
		task: string;
		succeeded: boolean;
		calls: number;
		inputTokens: { total: number | null; reported: number };
		outputTokens: { total: number | null; reported: number };
	}>;
	recent: Array<{
		id: string;
		task: string;
		succeeded: boolean;
		provider: string | null;
		modelId: string | null;
		inputTokens: number | null;
		outputTokens: number | null;
		occurredAt: string;
	}>;
};

type AdviceSource = {
	id: string;
	label: string;
	at: string | null;
	text: string;
};

function sourceText(value: string, limit: number) {
	return value
		.replace(/\s+/gu, " ")
		.replace(/\p{Cc}/gu, "")
		.trim()
		.slice(0, limit);
}

export function verifyAdvice(
	advice: z.infer<typeof crmAdviceSchema>,
	sources: AdviceSource[],
) {
	const toConfirm = [...advice.toConfirm];
	const recommendations = advice.recommendations.flatMap(
		({ suggestion, evidence }) => {
			const verified = evidence.flatMap(({ sourceId, quote }) => {
				const source = sources.find(({ id }) => id === sourceId);
				const literal = sourceText(quote, 260);
				return source && literal && source.text.includes(literal)
					? [{ sourceId, label: source.label, at: source.at, quote: literal }]
					: [];
			});
			if (verified.length) return [{ suggestion, evidence: verified }];
			toConfirm.push(suggestion);
			return [];
		},
	);
	return { recommendations, toConfirm: Array.from(new Set(toConfirm)) };
}

const pendingTerm =
	/\b(?:pric(?:e|es|ing)|quot(?:e|es|ation)|delivery|lead\s+time|ship(?:ping)?\s+date)\b|报价|報價|价格|價格|单价|單價|交期|交付|交货|交貨|到货|到貨|发货|發貨/iu;
const unconfirmed =
	/\b(?:unconfirmed|pending confirmation|(?:not(?: yet)?|yet to) (?:be |been )?confirm(?:ed)?|cannot (?:yet )?confirm)\b|(?:未|还没|還沒|未能|无法|無法|待)确[认認]|(?:未|還沒|未能|無法|待)確認/iu;

function completeCustomerAdvice(
	advice: ReturnType<typeof verifyAdvice>,
	sources: AdviceSource[],
	language: "en" | "zh",
) {
	const activity = sources.find(({ id }) => id.startsWith("activity-"));
	const source = activity ?? sources[0];
	if (!source) return advice;
	const sentences =
		source.text.match(/[^。！？.!?;；]+[。！？.!?;；]?/gu) ?? [];
	const recommendations = [...advice.recommendations];
	const hasSource = activity
		? recommendations.some(({ evidence }) =>
				evidence.some(({ sourceId }) => sourceId.startsWith("activity-")),
			)
		: recommendations.length > 0;
	if (!hasSource) {
		const excerpt =
			sentences.find((sentence) =>
				/\b(?:ask(?:s|ed)?|request(?:s|ed)?|please|could you|would you)\b|询价|詢價|要求|希望|请提供|請提供/iu.test(
					sentence,
				),
			) ??
			sentences[0] ??
			source.text;
		recommendations.unshift({
			suggestion: activity
				? language === "en"
					? "Review the latest readable communication before deciding what to address next."
					: "根据最近一条可读沟通记录，核对下一步需要回复或跟进的事项。"
				: language === "en"
					? "Use the saved customer details to prepare a question for the next contact."
					: "参考已保存的客户资料，准备下次联系时需要核实的问题。",
			evidence: [
				{
					sourceId: source.id,
					label: source.label,
					at: source.at,
					quote: sourceText(excerpt, 260),
				},
			],
		});
	}
	const pending = activity
		? sentences
				.flatMap((sentence) =>
					sentence.split(/[,，]|\b(?:but|whereas)\b|但是|但|不过|不過/iu),
				)
				.map((clause) => sourceText(clause, 350))
				.filter(
					(clause) => pendingTerm.test(clause) && unconfirmed.test(clause),
				)
		: [];
	return {
		recommendations: recommendations.slice(0, 4),
		toConfirm: Array.from(new Set([...advice.toConfirm, ...pending])),
	};
}

@Injectable()
export class CrmAssistantService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
		@Inject(ConversationService)
		private readonly conversations: ConversationService,
		@Inject(CompaniesService) private readonly companies: CompaniesService,
		@Inject(ActivitiesService) private readonly activities: ActivitiesService,
		@Inject(MailAssistService) private readonly assistant: MailAssistService,
	) {}

	private async scoped<T>(
		userId: string,
		path: string,
		read: () => Promise<T>,
	) {
		const context = await authenticatedAccessContext(
			this.db,
			this.access,
			userId,
			path,
			false,
		);
		return context ? withAccess(context, read) : read();
	}

	private async resolve({ source, task }: Selection, userId: string) {
		if (task !== "advice")
			await this.access.assert(
				userId,
				task === "followup" ? "followup" : "mail",
				"create",
			);
		let origin:
			| { threadId: string; messageId?: string; mailboxAccountId?: string }
			| undefined;
		let company =
			source.kind === "company"
				? await this.scoped(userId, "companies.byId", () =>
						this.companies.byId(source.companyId, userId),
					)
				: null;
		if (source.kind === "mail") {
			origin = source;
		} else if (task === "reply") {
			const latest = await this.db.emailMessage.findFirst({
				where: {
					...ownMailMessages(userId),
					direction: "INBOUND",
					thread: { companyId: source.companyId },
				},
				orderBy: [{ sentAt: "desc" }, { id: "desc" }],
				select: { id: true, threadId: true },
			});
			if (!latest)
				throw new NotFoundException(
					"该客户在你的邮箱中没有可回复的来信，请先打开要回复的邮件。",
				);
			origin = { threadId: latest.threadId, messageId: latest.id };
		}

		const selectedOrigin = origin;
		const thread: Thread | undefined = selectedOrigin
			? await this.scoped(userId, "google.thread", () =>
					this.conversations.thread(
						selectedOrigin.threadId,
						userId,
						selectedOrigin.mailboxAccountId,
					),
				)
			: undefined;
		const message = selectedOrigin?.messageId
			? thread?.messages.find(({ id }) => id === selectedOrigin.messageId)
			: thread?.messages[0];
		if (origin && !message)
			throw new NotFoundException("找不到选中的邮件，或你没有权限读取该邮件。");
		if (task === "reply" && !thread?.canReply)
			throw new ForbiddenException("当前邮箱没有回复权限。");
		if (task === "followup" && !company) {
			const linkedCompanyId = thread?.company?.id;
			if (!linkedCompanyId)
				throw new BadRequestException(
					"这封邮件未关联客户。请先关联客户，或从客户详情打开写跟进。",
				);
			company = await this.scoped(userId, "companies.byId", () =>
				this.companies.byId(linkedCompanyId, userId),
			);
		}
		const contact = company?.primaryContact;
		const contactName =
			[contact?.firstName, contact?.lastName].filter(Boolean).join(" ") ||
			contact?.nickname ||
			null;
		const addresses =
			task !== "mail"
				? []
				: message?.direction === "INBOUND"
					? [{ email: message.fromEmail, name: message.fromName }]
					: message
						? message.recipients.filter(({ kind }) => kind === "to")
						: [
								{ email: contact?.email, name: contactName },
								{ email: company?.email, name: company?.name },
							];
		const recipients = addresses.flatMap(({ email, name }) => {
			const parsed = draftRecipientInput.safeParse({
				email,
				name: name?.slice(0, 200),
			});
			return parsed.success ? [parsed.data] : [];
		});
		return {
			company,
			message,
			contactName,
			target: {
				recipients: recipients.slice(0, message ? 100 : 1),
				company: company ? { id: company.id, name: company.name } : null,
				mail: message
					? {
							id: message.id,
							subject: message.subject ?? "",
							sentAt: message.sentAt,
							sender:
								message.direction === "INBOUND"
									? message.fromName || message.fromEmail
									: null,
						}
					: null,
			},
		};
	}

	async context(input: Selection, userId: string) {
		const { company, message, target } = await this.resolve(input, userId);
		if (company && !message) {
			if (input.task === "followup")
				await this.recentActivity(company.id, userId, input.task);
			if (input.task === "advice")
				await this.customerAdviceSources(company, userId);
		}
		return target;
	}

	private async recentActivity(
		companyId: string,
		userId: string,
		task: Selection["task"],
	) {
		const timeline = await this.scoped(userId, "activities.timeline", () =>
			this.activities.timeline(
				{
					companyId,
					filter: task === "followup" ? "notes" : "history",
					limit: 5,
				},
				userId,
			),
		).catch((error: unknown) => {
			if (task !== "followup" && error instanceof ForbiddenException)
				return null;
			throw error;
		});
		if (task !== "followup") return timeline?.entries;
		const entries = timeline?.entries.filter(
			({ subject, body }) => subject?.trim() || body?.trim(),
		);
		if (!entries?.length)
			throw new NotFoundException(
				"该客户没有可读的沟通记录，请先补充沟通记录。",
			);
		return entries;
	}

	private async customerAdviceSources(
		company: CustomerAdviceProfile,
		userId: string,
	): Promise<AdviceSource[]> {
		const entries = await this.recentActivity(company.id, userId, "advice");
		const label = sourceText(company.name, 200);
		const sources = [
			...(entries ?? []).map((entry, index) => ({
				id: `activity-${index + 1}`,
				label: sourceText(entry.subject || entry.type, 240),
				at: entry.occurredAt ?? entry.createdAt,
				text: sourceText(entry.body ?? "", 1000),
			})),
			{
				id: "description",
				label: `${label} · 客户简介`,
				at: null,
				text: sourceText(company.description ?? "", 1000),
			},
			{
				id: "product-interest",
				label: `${label} · 产品意向`,
				at: null,
				text: sourceText(company.productInterest ?? "", 1000),
			},
		].filter(({ text }) => text.length > 0);
		if (!sources.length)
			throw new NotFoundException(
				"该客户没有可读的沟通记录或客户资料，请先补充资料。",
			);
		return sources;
	}

	async polish({ text }: z.infer<typeof assistantPolishInput>, userId: string) {
		const result = await this.assistant.preview({
			action: "polish",
			instruction: "",
			language: "en",
			subject: "",
			body: text,
			context: "",
			usageUserId: userId,
		});
		if (!result.body.trim())
			throw new BadRequestException("AI 没有返回润色文本，请重试。");
		return { body: result.body };
	}

	async usage(userId: string): Promise<AssistantUsage> {
		const occurredAt = { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) };
		const where = { userId, occurredAt, task: { in: [...CRM_AI_TASKS] } };
		const [groups, recent] = await this.db.$transaction(
			[
				this.db.$queryRaw<
					Array<{
						task: string;
						succeeded: boolean;
						calls: number;
						inputTotal: number | null;
						inputReported: number;
						outputTotal: number | null;
						outputReported: number;
					}>
				>`
					SELECT task, succeeded, count(*)::int AS calls,
						sum("inputTokens")::double precision AS "inputTotal", count("inputTokens")::int AS "inputReported",
						sum("outputTokens")::double precision AS "outputTotal", count("outputTokens")::int AS "outputReported"
					FROM "crmAiCall"
					WHERE "userId" = ${userId} AND "occurredAt" >= ${occurredAt.gte}
						AND task IN (${Prisma.join([...CRM_AI_TASKS])})
					GROUP BY task, succeeded
				`,
				this.db.crmAiCall.findMany({
					where,
					take: 20,
					orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
					select: {
						id: true,
						task: true,
						succeeded: true,
						provider: true,
						modelId: true,
						inputTokens: true,
						outputTokens: true,
						occurredAt: true,
					},
				}),
			],
			{ isolationLevel: "RepeatableRead" },
		);
		return {
			groups: groups.map(
				({
					task,
					succeeded,
					calls,
					inputTotal,
					inputReported,
					outputTotal,
					outputReported,
				}) => ({
					task,
					succeeded,
					calls,
					inputTokens: { total: inputTotal, reported: inputReported },
					outputTokens: { total: outputTotal, reported: outputReported },
				}),
			),
			recent: recent.map((row) => ({
				...row,
				occurredAt: row.occurredAt.toISOString(),
			})),
		};
	}

	async draft(input: z.infer<typeof assistantDraftInput>, userId: string) {
		const { company, message, contactName, target } = await this.resolve(
			input,
			userId,
		);
		if (
			(target.mail?.id ?? null) !== input.expectedMessageId ||
			(target.company?.id ?? null) !== input.expectedCompanyId
		)
			throw new ConflictException(
				"来源已变化。请重新打开助手任务并确认邮件或客户。",
			);
		if (input.task === "advice") {
			const sources: AdviceSource[] = message
				? [
						{
							id: "mail",
							label: sourceText(message.subject ?? "", 240),
							at: message.sentAt,
							text: sourceText(
								message.body?.trim() || stripHtml(message.bodyHtml ?? ""),
								6000,
							),
						},
					]
				: company
					? await this.customerAdviceSources(company, userId)
					: [];
			const result = await this.assistant.preview({
				action: "advice",
				instruction: input.instruction,
				language: input.language,
				subject: "",
				body: "",
				context: JSON.stringify(sources),
				usageUserId: userId,
			});
			if (!result.advice)
				throw new BadRequestException(
					"AI 没有返回沟通建议，请补充说明后重试。",
				);
			const advice = verifyAdvice(result.advice, sources);
			return {
				...target,
				subject: "",
				body: "",
				advice:
					input.source.kind === "company" && !input.instruction
						? completeCustomerAdvice(advice, sources, input.language)
						: advice,
			};
		}
		const recentActivity =
			company && !message
				? await this.recentActivity(company.id, userId, input.task)
				: undefined;
		const context = JSON.stringify({
			company:
				input.task === "mail" && company
					? {
							name: company.name,
							primaryContact: contactName,
							description: company.description?.slice(0, 1000),
							productInterest: company.productInterest?.slice(0, 1000),
						}
					: company?.name,
			selectedEmail: message
				? {
						direction: message.direction,
						date: message.sentAt,
						sender: message.fromName,
						subject: message.subject,
						body: (
							message.body?.trim() || stripHtml(message.bodyHtml ?? "")
						).slice(0, 12000),
					}
				: undefined,
			recentActivity: recentActivity?.map(
				({ type, occurredAt, subject, body }) => ({
					type,
					occurredAt,
					subject,
					body: body?.slice(0, 1500),
				}),
			),
		});
		const draft = await this.assistant.preview({
			action: input.task,
			instruction: input.instruction,
			language: input.language,
			subject: (message?.subject ?? "").slice(0, 998),
			body: "",
			context: context.slice(0, 16000),
			usageUserId: userId,
		});
		if (
			!draft.body.trim() ||
			((input.task === "reply" || input.task === "mail") &&
				greetingOnly.test(draft.body.trim())) ||
			(input.task === "mail" && !draft.subject.trim())
		)
			throw new BadRequestException("AI 没有返回完整草稿，请重试。");
		return {
			...target,
			subject: draft.subject ?? "",
			body: draft.body,
			advice: null,
		};
	}
}
