import { Module } from "@nestjs/common";
import { AccessModule } from "../access/access.module";
import { GoogleModule } from "../google/google.module";
import { MailAutomationRouter } from "./mail-automation.router";
import { MailSendJobsService } from "./mail-send-jobs.service";
import { MailSendSchedulerService } from "./mail-send-scheduler.service";
import { MailTrackingController } from "./mail-tracking.controller";
import { MailTrackingService } from "./mail-tracking.service";

@Module({
	imports: [AccessModule, GoogleModule],
	controllers: [MailTrackingController],
	providers: [
		MailSendJobsService,
		MailSendSchedulerService,
		MailTrackingService,
		MailAutomationRouter,
	],
	exports: [MailSendJobsService, MailTrackingService],
})
export class MailAutomationModule {}
