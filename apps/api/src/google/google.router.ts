import { Inject } from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import { z } from "zod";
import {
	MailAssistService,
	mailAssistInput,
	mailReadAssistInput,
} from "../agent/mail-assist.service";
import {
	MailSalesAnalysisService,
	salesAnalysisInput,
} from "../agent/mail-sales-analysis.service";
import {
	MailSummaryService,
	mailSummaryKey,
	saveMailSummaryInput,
} from "../agent/mail-summary.service";
import { salesOrderPdfConversionReady } from "../deals/sales-order-document-pdf";
import { MailLeadIntakeService } from "../mail/mail-lead-intake.service";
import { mailRuntime } from "../mail/mail-runtime";
import { undoMailStateInput } from "../mail/mail-state-undo";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import { ConversationService } from "./conversation.service";
import { EmailDraftService } from "./email-draft.service";
import {
	gmailSentBackfillAccountInput,
	gmailSentBackfillInput,
} from "./gmail-sent-backfill";
import { GmailSyncService } from "./gmail-sync.service";
import {
	attachmentInput,
	bulkMessageStateInput,
	bulkThreadStateInput,
	calendarEventInput,
	deleteDraftInput,
	draftAttachmentDeleteInput,
	draftAttachmentInput,
	draftInput,
	draftSnapshotInput,
	mailCountsInput,
	mailInquiryInput,
	mailSelectionInput,
	manualLeadInput,
	markThreadReadInput,
	purgeThreadsInput,
	recipientSuggestionInput,
	recoverSendInput,
	saveDraftInput,
	sendAttemptInput,
	sendDraftInput,
	sendHistoryInput,
	sendZohoMailInput,
	setAutoCreateInput,
	setMailSystemTagsInput,
	suppressDomainInput,
	threadInput,
	threadListInput,
	threadStateInput,
	zohoConnectInput,
} from "./google.contracts";
import { GoogleConnectionService } from "./google-connection.service";
import { GoogleSyncService } from "./google-sync.service";
import { mailCollisionInput } from "./mail-collision";
import {
	applyLibraryInput,
	MailComposeService,
	startComposeInput,
} from "./mail-compose.service";
import { MailInquiryService } from "./mail-inquiry.service";
import { MailPurgeService } from "./mail-purge.service";
import { ProviderDraftSyncService } from "./provider-draft-sync.service";
import { ZohoConnectionService } from "./zoho-connection.service";

@Router({ alias: "google" })
@UseMiddlewares(AuthMiddleware)
export class GoogleRouter {
	constructor(
		@Inject(MailSalesAnalysisService)
		private readonly salesAnalysis: MailSalesAnalysisService,
		@Inject(MailAssistService) private readonly mailAssist: MailAssistService,
		@Inject(GoogleConnectionService)
		private readonly connection: GoogleConnectionService,
		@Inject(GoogleSyncService) private readonly sync: GoogleSyncService,
		@Inject(GmailSyncService) private readonly gmailSync: GmailSyncService,
		@Inject(ConversationService)
		private readonly conversations: ConversationService,
		@Inject(MailLeadIntakeService)
		private readonly leadIntake: MailLeadIntakeService,
		@Inject(ZohoConnectionService)
		private readonly zoho: ZohoConnectionService,
		@Inject(EmailDraftService)
		private readonly draftService: EmailDraftService,
		@Inject(MailComposeService) private readonly composer: MailComposeService,
		@Inject(MailInquiryService) private readonly inquiries: MailInquiryService,
		@Inject(MailPurgeService) private readonly purge: MailPurgeService,
		@Inject(MailSummaryService) private readonly summaries: MailSummaryService,
		@Inject(ProviderDraftSyncService)
		private readonly providerDrafts?: ProviderDraftSyncService,
	) {}

	@Query({ input: mailCollisionInput })
	mailCollisions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailCollisionInput>,
	) {
		return this.composer.collisions(input, ctx.user.id);
	}

	@Mutation({ input: setMailSystemTagsInput })
	setSystemTags(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof setMailSystemTagsInput>,
	) {
		return this.conversations.setSystemTags(
			ctx.user.id,
			input.messageId,
			input.tagIds,
		);
	}

	@Mutation({ input: gmailSentBackfillInput })
	async backfillGmailSent(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof gmailSentBackfillInput>,
	) {
		await this.gmailSync.queueSentBackfill(
			ctx.user.id,
			input.mailboxAccountId,
			{ after: input.after, before: input.before },
		);
		const result = await this.sync.runOne(
			ctx.user.id,
			"gmail",
			input.mailboxAccountId,
		);
		return {
			queued: true,
			mailboxAccountId: input.mailboxAccountId,
			status: result?.status ?? "skipped",
			messagesWritten:
				result && "messagesWritten" in result
					? (result.messagesWritten ?? 0)
					: 0,
		};
	}

	@Query({ input: gmailSentBackfillAccountInput })
	async gmailSentBackfillState(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("mailboxAccountId") mailboxAccountId: string,
	) {
		return this.gmailSync.sentBackfillState(ctx.user.id, mailboxAccountId);
	}

	@Mutation({ input: gmailSentBackfillAccountInput })
	async continueGmailSentBackfill(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("mailboxAccountId") mailboxAccountId: string,
	) {
		const state = await this.gmailSync.sentBackfillState(
			ctx.user.id,
			mailboxAccountId,
		);
		if (!state.pending || !state.connected)
			return { status: "skipped" as const, messagesWritten: 0 };
		const result = await this.sync.runOne(
			ctx.user.id,
			"gmail",
			mailboxAccountId,
		);
		return {
			status: result?.status ?? "skipped",
			messagesWritten:
				result && "messagesWritten" in result
					? (result.messagesWritten ?? 0)
					: 0,
		};
	}

	@Query({ input: threadInput })
	async inquiryOptions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("threadId") threadId: string,
	) {
		return this.inquiries.options(threadId, ctx.user.id);
	}

	@Mutation({ input: mailInquiryInput })
	async linkInquiry(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailInquiryInput>,
	) {
		return this.inquiries.link(input, ctx.user.id);
	}

	@Query()
	async status(@Ctx() ctx: AuthedTrpcContext) {
		return this.connection.status(ctx.user.id);
	}

	@Query()
	async mailRuntime(@Ctx() _ctx: AuthedTrpcContext) {
		const [aiAvailable, quotationPdfAvailable] = await Promise.all([
			this.mailAssist.available(),
			salesOrderPdfConversionReady(),
		]);
		return { ...mailRuntime(), aiAvailable, quotationPdfAvailable };
	}

	@Mutation({ input: mailAssistInput })
	async assistMail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailAssistInput>,
	) {
		return this.mailAssist.generate(input, ctx.user.id);
	}

	@Mutation({ input: mailReadAssistInput })
	async readMailAssist(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailReadAssistInput>,
	) {
		return this.mailAssist.read(input, ctx.user.id);
	}

	@Query({ input: mailSummaryKey })
	async mailSummaryHistory(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailSummaryKey>,
	) {
		return this.summaries.history(input.messageId, ctx.user.id);
	}

	@Mutation({ input: saveMailSummaryInput })
	async saveMailSummary(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveMailSummaryInput>,
	) {
		return this.summaries.save(input, ctx.user.id);
	}

	@Mutation({ input: salesAnalysisInput })
	async ensureSalesAnalysis(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof salesAnalysisInput>,
	) {
		return this.salesAnalysis.ensure(input, ctx.user.id);
	}

	@Query({
		input: z.object({
			email: z.string().email(),
			page: z.number().int().min(0).max(10000).default(0),
			attachmentsOnly: z.boolean().default(false),
		}),
	})
	async correspondence(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: { email: string; page: number; attachmentsOnly: boolean },
	) {
		return this.conversations.correspondence(input, ctx.user.id);
	}

	@Mutation()
	async purgeSyncedData(@Ctx() ctx: AuthedTrpcContext) {
		return this.connection.purgeSyncedData(ctx.user.id);
	}

	@Mutation()
	async revokeAccess(@Ctx() ctx: AuthedTrpcContext) {
		return this.connection.revoke(ctx.user.id);
	}

	@Mutation()
	async syncNow(@Ctx() ctx: AuthedTrpcContext) {
		await this.sync.runForUser(ctx.user.id);
		return this.connection.status(ctx.user.id);
	}

	@Mutation()
	async refreshMail(@Ctx() ctx: AuthedTrpcContext) {
		return this.sync.refreshMail(ctx.user.id);
	}

	@Mutation({ input: setAutoCreateInput })
	async setAutoCreate(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof setAutoCreateInput>,
	) {
		await this.connection.setAutoCreate(
			ctx.user.id,
			input.source,
			input.enabled,
		);
		return this.connection.status(ctx.user.id);
	}

	@Query()
	async zohoStatus(@Ctx() ctx: AuthedTrpcContext) {
		return this.zoho.status(ctx.user.id);
	}

	@Mutation({ input: zohoConnectInput })
	async connectZoho(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof zohoConnectInput>,
	) {
		return this.zoho.connect(ctx.user.id, input);
	}

	@Mutation()
	async disconnectZoho(@Ctx() ctx: AuthedTrpcContext) {
		return this.zoho.disconnect(ctx.user.id);
	}

	@Mutation()
	async syncZohoNow(@Ctx() ctx: AuthedTrpcContext) {
		return this.zoho.syncNow(ctx.user.id);
	}

	@Mutation({ input: sendZohoMailInput })
	async sendZohoMail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sendZohoMailInput>,
	) {
		const draft = await this.draftService.save(
			{
				...input,
				to: input.to.map((email) => ({ email })),
				cc: (input.cc ?? []).map((email) => ({ email })),
				bcc: (input.bcc ?? []).map((email) => ({ email })),
			},
			ctx.user.id,
		);
		const result = await this.draftService.send(
			draft.id,
			ctx.user.id,
			draft.contentVersion,
			[],
		);
		const sent = await this.draftService.get(draft.id, ctx.user.id);
		return {
			...result,
			from: sent.sentFrom ?? "",
			to: input.to,
			subject: input.subject,
		};
	}

	@Mutation({ input: startComposeInput })
	async startCompose(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof startComposeInput>,
	) {
		return this.composer.start(input, ctx.user.id);
	}

	@Mutation({ input: applyLibraryInput })
	async applyLibrary(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof applyLibraryInput>,
	) {
		return this.composer.apply(input, ctx.user.id);
	}

	@Query()
	async drafts(@Ctx() ctx: AuthedTrpcContext) {
		return this.draftService.list(ctx.user.id);
	}

	@Mutation()
	async refreshDrafts(@Ctx() ctx: AuthedTrpcContext) {
		return (
			(await this.providerDrafts?.pull(ctx.user.id)) ?? {
				supported: 0,
				imported: 0,
				updated: 0,
				conflicts: 0,
				failed: 0,
			}
		);
	}

	@Mutation({ input: draftSnapshotInput })
	async syncDraft(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof draftSnapshotInput>,
	) {
		return (
			(await this.providerDrafts?.push(input, ctx.user.id)) ?? {
				status: "local" as const,
			}
		);
	}

	@Query({ input: draftInput })
	async draft(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("draftId") draftId: string,
	) {
		return this.draftService.get(draftId, ctx.user.id);
	}

	@Mutation({ input: saveDraftInput })
	async saveDraft(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveDraftInput>,
	) {
		return this.draftService.save(input, ctx.user.id);
	}

	@Mutation({ input: draftAttachmentInput })
	async addDraftAttachment(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof draftAttachmentInput>,
	) {
		return this.draftService.addAttachment(input, ctx.user.id);
	}

	@Mutation({ input: draftAttachmentDeleteInput })
	async removeDraftAttachment(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof draftAttachmentDeleteInput>,
	) {
		return this.draftService.removeAttachment(input, ctx.user.id);
	}

	@Mutation({ input: deleteDraftInput })
	async deleteDraft(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof deleteDraftInput>,
	) {
		return this.draftService.remove(
			input.draftId,
			ctx.user.id,
			input.expectedContentVersion,
			input.expectedAttachmentIds,
		);
	}

	@Mutation({ input: sendDraftInput })
	async sendDraft(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sendDraftInput>,
	) {
		return this.draftService.send(
			input.draftId,
			ctx.user.id,
			input.expectedContentVersion,
			input.expectedAttachmentIds,
			input.expectedSender,
		);
	}

	@Query()
	async sendAttempts(@Ctx() ctx: AuthedTrpcContext) {
		return this.draftService.sendAttempts(ctx.user.id);
	}

	@Query({ input: sendAttemptInput })
	async sendAttempt(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sendAttemptInput>,
	) {
		return this.draftService.sendAttempt(input.attemptId, ctx.user.id);
	}

	@Query({ input: sendHistoryInput })
	async sendHistory(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sendHistoryInput>,
	) {
		return this.draftService.sendHistory(
			ctx.user.id,
			input.cursor,
			input.failedOnly,
		);
	}

	@Mutation({ input: recoverSendInput })
	async recoverSend(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof recoverSendInput>,
	) {
		return this.draftService.recoverSend(input, ctx.user.id);
	}

	@Query({ input: z.object({ email: z.string().trim().email().max(320) }) })
	async recipientTimeZone(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("email") email: string,
	) {
		return this.conversations.recipientTimeZone(email, ctx.user.id);
	}

	@Query({ input: recipientSuggestionInput })
	async recipientSuggestions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof recipientSuggestionInput>,
	) {
		return this.conversations.recipientSuggestions(input, ctx.user.id);
	}

	@Mutation()
	async backfillZoho(@Ctx() ctx: AuthedTrpcContext) {
		return this.zoho.backfill(ctx.user.id);
	}

	@Mutation({ input: z.object({ enabled: z.boolean() }) })
	async setZohoAutoCreate(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: { enabled: boolean },
	) {
		return this.zoho.setAutoCreate(ctx.user.id, input.enabled);
	}

	@Mutation({ input: suppressDomainInput })
	async suppressDomain(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof suppressDomainInput>,
	) {
		return this.connection.suppressDomain(
			input.domain,
			{
				reason: input.reason,
				purge: input.purge,
			},
			ctx.user.id,
		);
	}

	@Query({ input: threadInput })
	async thread(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("threadId") threadId: string,
		@Input("mailboxAccountId") mailboxAccountId?: string,
		@Input("includeCustomerActions") includeCustomerActions?: boolean,
	) {
		return this.conversations.thread(
			threadId,
			ctx.user.id,
			mailboxAccountId,
			includeCustomerActions,
		);
	}

	@Query({ input: attachmentInput })
	async attachment(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("attachmentId") attachmentId: string,
	) {
		return this.conversations.attachment(attachmentId, ctx.user.id);
	}

	@Query({ input: threadListInput })
	async threads(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.input<typeof threadListInput>,
	) {
		return this.conversations.threads(threadListInput.parse(raw), ctx.user.id);
	}

	@Query({ input: mailSelectionInput })
	async mailSelection(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.input<typeof mailSelectionInput>,
	) {
		return this.conversations.selection(
			mailSelectionInput.parse(raw),
			ctx.user.id,
		);
	}

	@Mutation({ input: bulkMessageStateInput })
	async bulkMessageState(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof bulkMessageStateInput>,
	) {
		return this.conversations.bulkMessageState(input, ctx.user.id);
	}

	@Query({ input: mailCountsInput })
	async mailCounts(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailCountsInput>,
	) {
		return this.conversations.folderCounts(
			ctx.user.id,
			input?.scope,
			input?.mailboxAccountId,
		);
	}

	@Mutation()
	async relinkUnmatched(@Ctx() ctx: AuthedTrpcContext) {
		return this.conversations.relinkUnmatched(200, ctx.user.id);
	}

	@Mutation({ input: threadStateInput })
	async createCustomerFromThread(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("threadId") threadId: string,
	) {
		return this.leadIntake.createCustomerFromThread(threadId, ctx.user.id);
	}

	@Mutation({ input: manualLeadInput })
	async createCustomerFromThreadManual(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof manualLeadInput>,
	) {
		return this.leadIntake.createCustomerFromThreadManual(
			input.threadId,
			input,
			ctx.user.id,
		);
	}

	@Mutation({ input: markThreadReadInput })
	async markThreadRead(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("threadId") threadId: string,
		@Input("read") read: boolean,
	) {
		return this.conversations.markThreadRead(threadId, read, ctx.user.id);
	}

	@Mutation({ input: threadStateInput })
	async toggleThreadStar(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("threadId") threadId: string,
		@Input("starred") starred?: boolean,
	) {
		return this.conversations.toggleThreadStar(threadId, ctx.user.id, starred);
	}

	@Mutation({
		input: z.object({ messageId: z.string().min(1), pinned: z.boolean() }),
	})
	async setMessagePinned(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("messageId") messageId: string,
		@Input("pinned") pinned: boolean,
	) {
		return this.conversations.setMessagePinned(messageId, pinned, ctx.user.id);
	}

	@Mutation({ input: threadStateInput })
	async trashThread(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("threadId") threadId: string,
	) {
		return this.conversations.trashThread(threadId, ctx.user.id);
	}

	@Mutation({ input: threadStateInput })
	async restoreThread(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("threadId") threadId: string,
	) {
		return this.conversations.restoreThread(threadId, ctx.user.id);
	}

	@Mutation({ input: bulkThreadStateInput })
	async bulkThreadStateUndoable(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof bulkThreadStateInput>,
	) {
		return this.conversations.undoableThreadState(input, ctx.user.id);
	}

	@Mutation({ input: undoMailStateInput })
	async undoMailState(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof undoMailStateInput>,
	) {
		return this.conversations.undoThreadState(input.token, ctx.user.id);
	}

	@Mutation({ input: purgeThreadsInput })
	async purgeThreads(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("threadIds") threadIds: string[],
	) {
		return this.purge.purgeThreads(threadIds, ctx.user.id);
	}

	@Mutation({ input: bulkThreadStateInput })
	async bulkThreadState(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof bulkThreadStateInput>,
	) {
		return this.conversations.bulkThreadState(input, ctx.user.id);
	}

	@Query({ input: calendarEventInput })
	async event(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("eventId") eventId: string,
	) {
		return this.conversations.event(eventId, ctx.user.id);
	}
}
