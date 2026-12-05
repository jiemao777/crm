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
	bulkMailActionInput,
	bulkMailInput,
	bulkMailItemsInput,
	cancelScheduledMailInput,
	scheduleMailInput,
} from "./mail-automation.contracts";
import { mailSendQueueEnabled } from "./mail-queue-runtime";
import { MailSendJobsService } from "./mail-send-jobs.service";
import {
	trackingDetailPageInput,
	trackingListPageInput,
} from "./mail-tracking.contracts";
import { MailTrackingService } from "./mail-tracking.service";

@Router({ alias: "mailAutomation" })
@UseMiddlewares(AuthMiddleware)
export class MailAutomationRouter {
	constructor(
		@Inject(MailSendJobsService) private readonly jobs: MailSendJobsService,
		@Inject(MailTrackingService) private readonly tracking: MailTrackingService,
	) {}

	@Query()
	async jobsList(@Ctx() ctx: AuthedTrpcContext) {
		return this.jobs.list(ctx.user.id);
	}

	@Query({ input: bulkMailItemsInput })
	async bulkItems(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof bulkMailItemsInput>,
	) {
		return this.jobs.bulkItems(ctx.user.id, input);
	}

	@Mutation({ input: scheduleMailInput })
	async scheduleSend(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof scheduleMailInput>,
	) {
		return this.jobs.schedule(ctx.user.id, input);
	}

	@Mutation({ input: bulkMailInput })
	async bulkSend(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof bulkMailInput>,
	) {
		return this.jobs.bulkSend(ctx.user.id, input);
	}

	@Mutation({ input: cancelScheduledMailInput })
	async cancelSchedule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof cancelScheduledMailInput>,
	) {
		return this.jobs.cancel(ctx.user.id, input.jobId, input.version);
	}

	@Mutation({ input: bulkMailActionInput })
	async bulkAction(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof bulkMailActionInput>,
	) {
		return this.jobs.bulkAction(
			ctx.user.id,
			input.bulkId,
			input.version,
			input.action,
		);
	}

	@Query()
	async trackingList(@Ctx() ctx: AuthedTrpcContext) {
		return this.tracking.list(ctx.user.id);
	}

	@Query({ input: trackingListPageInput })
	async trackingListPage(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof trackingListPageInput>,
	) {
		return this.tracking.listPage(ctx.user.id, input);
	}

	@Query({ input: trackingDetailPageInput })
	async trackingDetailPage(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof trackingDetailPageInput>,
	) {
		return this.tracking.detailPage(ctx.user.id, input);
	}

	@Query({ input: z.object({ trackingId: z.string().min(1) }) })
	async trackingDetail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("trackingId") trackingId: string,
	) {
		return this.tracking.detail(ctx.user.id, trackingId);
	}

	@Query()
	async capabilities(@Ctx() _ctx: AuthedTrpcContext) {
		return {
			tracking: this.tracking.available(),
			queueEnabled: mailSendQueueEnabled(),
		};
	}
}
