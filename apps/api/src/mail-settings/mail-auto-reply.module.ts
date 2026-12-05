import { Module } from "@nestjs/common";
import { MailTransportModule } from "../zoho/mail-transport.module";
import { MailAutoReplyService } from "./mail-auto-reply.service";
import { MailAutoReplyEventsService } from "./mail-auto-reply-events.service";
import { MailAutoReplyLeaseService } from "./mail-auto-reply-lease.service";
import { MailAutoReplyReservationService } from "./mail-auto-reply-reservation.service";
import { MailAutoReplyRunnerService } from "./mail-auto-reply-runner.service";
import { MailAutoReplySchedulerService } from "./mail-auto-reply-scheduler.service";

@Module({
	imports: [MailTransportModule],
	providers: [
		MailAutoReplyEventsService,
		MailAutoReplyService,
		MailAutoReplyLeaseService,
		MailAutoReplyReservationService,
		MailAutoReplyRunnerService,
		MailAutoReplySchedulerService,
	],
	exports: [MailAutoReplyService, MailAutoReplyReservationService],
})
export class MailAutoReplyModule {}
