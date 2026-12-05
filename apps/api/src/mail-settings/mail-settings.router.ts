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
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	mailAutoReplyScopeInput,
	saveMailAutoReplyInput,
} from "./mail-auto-reply.contracts";
import { MailAutoReplyService } from "./mail-auto-reply.service";
import {
	desktopNotificationInput,
	mailboxAccountScopeInput,
	mailNotificationInput,
	quickTextInput,
	quickTextListInput,
	removeQuickTextInput,
	resetAccountPreferencesInput,
	savePreferencesInput,
	saveQuickTextInput,
} from "./mail-settings.contracts";
import { MailSettingsService } from "./mail-settings.service";

@Router({ alias: "mailSettings" })
@UseMiddlewares(AuthMiddleware)
export class MailSettingsRouter {
	constructor(
		@Inject(MailSettingsService) private readonly settings: MailSettingsService,
		@Inject(MailAutoReplyService)
		private readonly autoReplies: MailAutoReplyService,
	) {}
	@Query({ input: mailAutoReplyScopeInput })
	async autoReply(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailAutoReplyScopeInput>,
	) {
		return this.autoReplies.preference(ctx.user.id, input);
	}
	@Mutation({ input: saveMailAutoReplyInput })
	async saveAutoReply(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveMailAutoReplyInput>,
	) {
		return this.autoReplies.save(ctx.user.id, input);
	}
	@Query({ input: mailboxAccountScopeInput })
	async preferences(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailboxAccountScopeInput>,
	) {
		return this.settings.preferences(input, ctx.user.id);
	}
	@Query()
	async options(@Ctx() ctx: AuthedTrpcContext) {
		return this.settings.options(ctx.user.id);
	}
	@Query({ input: mailNotificationInput })
	async notifications(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailNotificationInput>,
	) {
		return this.settings.notifications(input, ctx.user.id);
	}
	@Query({ input: desktopNotificationInput })
	async desktopNotifications(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof desktopNotificationInput>,
	) {
		return this.settings.desktopNotifications(input, ctx.user.id);
	}
	@Mutation({ input: savePreferencesInput })
	async savePreferences(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof savePreferencesInput>,
	) {
		return this.settings.savePreferences(input, ctx.user.id);
	}
	@Mutation({ input: resetAccountPreferencesInput })
	async resetAccountPreferences(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof resetAccountPreferencesInput>,
	) {
		return this.settings.resetAccountPreferences(input, ctx.user.id);
	}
	@Query({ input: quickTextListInput })
	async quickTexts(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof quickTextListInput>,
	) {
		return this.settings.quickTexts(input, ctx.user.id);
	}
	@Query({ input: quickTextInput })
	async quickText(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof quickTextInput>,
	) {
		return this.settings.quickText(input, ctx.user.id);
	}
	@Mutation({ input: saveQuickTextInput })
	async saveQuickText(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveQuickTextInput>,
	) {
		return this.settings.saveQuickText(input, ctx.user.id);
	}
	@Mutation({ input: removeQuickTextInput })
	async removeQuickText(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof removeQuickTextInput>,
	) {
		return this.settings.removeQuickText(input, ctx.user.id);
	}
}
