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
	activityCreateInput,
	activityTemplateDeleteInput,
	activityTemplateListInput,
	activityTemplateSaveInput,
	completeInput,
	customerTimelineInput,
	myTasksInput,
	rescheduleInput,
	timelineCountsInput,
	timelineInput,
} from "./activities.contracts";
import { ActivitiesService } from "./activities.service";
import { ActivityTemplatesService } from "./activity-templates.service";
import { CustomerTimelineService } from "./customer-timeline.service";

@Router({ alias: "activities" })
@UseMiddlewares(AuthMiddleware)
export class ActivitiesRouter {
	constructor(
		@Inject(ActivitiesService) private readonly activities: ActivitiesService,
		@Inject(ActivityTemplatesService)
		private readonly templates: ActivityTemplatesService,
		@Inject(CustomerTimelineService)
		private readonly customer: CustomerTimelineService,
	) {}

	@Query({ input: customerTimelineInput })
	async customerTimeline(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerTimelineInput>,
	) {
		return this.customer.list(input, ctx.user.id);
	}

	@Query({ input: timelineInput })
	async timeline(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof timelineInput>,
	) {
		return this.activities.timeline(input, ctx.user.id);
	}

	@Query({ input: timelineCountsInput })
	async timelineCounts(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof timelineCountsInput>,
	) {
		return this.activities.timelineCounts(input, ctx.user.id);
	}

	@Query({ input: myTasksInput })
	async myTasks(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof myTasksInput>,
	) {
		return this.activities.myTasks(input, ctx.user.id);
	}

	@Mutation({ input: activityCreateInput })
	async create(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof activityCreateInput>,
	) {
		return this.activities.create(input, ctx.user.id);
	}

	@Mutation({ input: completeInput })
	async complete(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof completeInput>,
	) {
		return this.activities.complete(
			input.id,
			input.completed,
			ctx.user.id,
			input.result,
		);
	}

	@Mutation({ input: rescheduleInput })
	async reschedule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof rescheduleInput>,
	) {
		return this.activities.reschedule(
			input.id,
			new Date(input.dueAt),
			ctx.user.id,
		);
	}

	@Query({ input: activityTemplateListInput })
	async templateList(@Ctx() ctx: AuthedTrpcContext) {
		return this.templates.list(ctx.user.id);
	}

	@Mutation({ input: activityTemplateSaveInput })
	async templateSave(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof activityTemplateSaveInput>,
	) {
		return this.templates.save(ctx.user.id, input);
	}

	@Mutation({ input: activityTemplateDeleteInput })
	async templateDelete(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof activityTemplateDeleteInput>,
	) {
		return this.templates.delete(ctx.user.id, input);
	}
}
