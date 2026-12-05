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
	formChangeInput,
	formIdInput,
	formListInput,
	formReminderReadInput,
	formSettingsInput,
	WebsiteInquiryService,
} from "./website-inquiry.service";

@Router({ alias: "websiteInquiry" })
@UseMiddlewares(AuthMiddleware)
export class WebsiteInquiryRouter {
	constructor(
		@Inject(WebsiteInquiryService)
		private readonly service: WebsiteInquiryService,
	) {}
	@Query({ input: formListInput })
	async list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof formListInput>,
	) {
		return this.service.list(ctx.user.id, input);
	}
	@Query({ input: formIdInput })
	async detail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof formIdInput>,
	) {
		return this.service.detail(ctx.user.id, input.messageId);
	}
	@Query()
	async unreadSummary(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.unreadSummary(ctx.user.id);
	}
	@Query()
	async owners(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.owners(ctx.user.id);
	}
	@Query({ input: formIdInput })
	async reminderDetail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof formIdInput>,
	) {
		return this.service.reminderDetail(ctx.user.id, input.messageId);
	}
	@Mutation({ input: formReminderReadInput })
	async markReminderRead(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof formReminderReadInput>,
	) {
		return this.service.markReminderRead(ctx.user.id, input);
	}
	@Query()
	async members(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.members(ctx.user.id);
	}
	@Query()
	async settings(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.settings(ctx.user.id);
	}
	@Query({ input: formIdInput })
	async getMine(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof formIdInput>,
	) {
		return this.service.getMine(ctx.user.id, input.messageId);
	}
	@Mutation({ input: formSettingsInput })
	async saveSettings(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof formSettingsInput>,
	) {
		return this.service.saveSettings(ctx.user.id, input);
	}
	@Mutation({ input: formChangeInput })
	async change(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof formChangeInput>,
	) {
		return this.service.change(ctx.user.id, input);
	}
}
