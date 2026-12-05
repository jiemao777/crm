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
	dashboardInsightsInput,
	dashboardSummaryInput,
	dashboardTaskPageInput,
	workbenchAgendaInput,
	workbenchReminderSettingsInput,
} from "./dashboard.contracts";
import { DashboardService } from "./dashboard.service";
import { DashboardInsightsService } from "./dashboard-insights.service";

import { WorkbenchSchedulesService } from "./workbench-schedules.service";

@Router({ alias: "dashboard" })
@UseMiddlewares(AuthMiddleware)
export class DashboardRouter {
	constructor(
		@Inject(WorkbenchSchedulesService)
		private readonly workbench: WorkbenchSchedulesService,
		@Inject(DashboardService) private readonly dashboard: DashboardService,
		@Inject(DashboardInsightsService)
		private readonly insightsService: DashboardInsightsService,
	) {}

	@Query({ input: dashboardSummaryInput })
	async summary(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof dashboardSummaryInput>,
	) {
		return this.dashboard.summary(ctx.user.id, input);
	}

	@Query({ input: dashboardTaskPageInput })
	tasks(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof dashboardTaskPageInput>,
	) {
		return this.dashboard.tasks(ctx.user.id, input);
	}

	@Query({ input: dashboardInsightsInput })
	async insights(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof dashboardInsightsInput>,
	) {
		return this.insightsService.insights(ctx.user.id, input);
	}
	@Query({ input: workbenchAgendaInput })
	agenda(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof workbenchAgendaInput>,
	) {
		return this.workbench.agenda(ctx.user.id, input);
	}

	@Query()
	reminderPreferences(@Ctx() ctx: AuthedTrpcContext) {
		return this.workbench.preferences(ctx.user.id);
	}

	@Mutation({ input: workbenchReminderSettingsInput })
	saveReminderPreferences(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof workbenchReminderSettingsInput>,
	) {
		return this.workbench.savePreferences(ctx.user.id, input);
	}
}
