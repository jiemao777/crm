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
	partnerReviewDecisionInput,
	partnerReviewListInput,
} from "./partner-reviews.contracts";
import { PartnerReviewsService } from "./partner-reviews.service";

@Router({ alias: "partnerReviews" })
@UseMiddlewares(AuthMiddleware)
export class PartnerReviewsRouter {
	constructor(
		@Inject(PartnerReviewsService)
		private readonly reviews: PartnerReviewsService,
	) {}

	@Query({ input: partnerReviewListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof partnerReviewListInput>,
	) {
		return this.reviews.list(ctx.user.id, input);
	}

	@Mutation({ input: partnerReviewDecisionInput })
	decide(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof partnerReviewDecisionInput>,
	) {
		return this.reviews.decide(ctx.user.id, input);
	}
}
