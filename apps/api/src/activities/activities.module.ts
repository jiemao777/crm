import { Module } from "@nestjs/common";
import { CompaniesModule } from "../companies/companies.module";
import { TrpcModule } from "../trpc/trpc.module";
import { ActivitiesRouter } from "./activities.router";
import { ActivitiesService } from "./activities.service";
import { ActivityTemplatesService } from "./activity-templates.service";
import { CustomerTimelineService } from "./customer-timeline.service";

@Module({
	imports: [TrpcModule, CompaniesModule],
	providers: [
		ActivitiesService,
		ActivityTemplatesService,
		CustomerTimelineService,
		ActivitiesRouter,
	],
	exports: [ActivitiesService],
})
export class ActivitiesModule {}
