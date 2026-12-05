import { Inject } from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import type { z } from "zod";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	feedbackCreateInput,
	feedbackDetailInput,
	feedbackListInput,
	feedbackMarkReadInput,
	feedbackUpdateInput,
} from "./feedback.contracts";
import { FeedbackService } from "./feedback.service";

@Router({ alias: "feedback" })
@UseMiddlewares(AuthMiddleware)
export class FeedbackRouter {
	constructor(
		@Inject(FeedbackService)
		private readonly feedback: FeedbackService,
	) {}

	@Query()
	unreadSummary(@Ctx() ctx: AuthedTrpcContext) {
		return this.feedback.unreadSummary(ctx.user.id);
	}

	@Query({ input: feedbackListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof feedbackListInput>,
	) {
		return this.feedback.list(ctx.user.id, input);
	}

	@Query({ input: feedbackDetailInput })
	detail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof feedbackDetailInput>,
	) {
		return this.feedback.detail(ctx.user.id, input.id);
	}

	@Mutation({ input: feedbackCreateInput })
	create(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof feedbackCreateInput>,
	) {
		return this.feedback.create(ctx.user.id, input);
	}

	@Mutation({ input: feedbackUpdateInput })
	update(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof feedbackUpdateInput>,
	) {
		return this.feedback.update(ctx.user.id, input);
	}

	@Mutation({ input: feedbackMarkReadInput })
	markRead(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof feedbackMarkReadInput>,
	) {
		return this.feedback.markRead(ctx.user.id, input.id);
	}

	@Mutation()
	markAllRead(@Ctx() ctx: AuthedTrpcContext) {
		return this.feedback.markAllRead(ctx.user.id);
	}
}
