import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { DashboardRouter } from "./dashboard.router";
import { DashboardService } from "./dashboard.service";
import { DashboardInsightsService } from "./dashboard-insights.service";

import { WorkbenchSchedulesService } from "./workbench-schedules.service";

@Module({
	imports: [TrpcModule],
	providers: [
		WorkbenchSchedulesService,
		DashboardService,
		DashboardInsightsService,
		DashboardRouter,
	],
})
export class DashboardModule {}
