import { Module } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module";
import { CompaniesModule } from "../companies/companies.module";
import { GoogleMatchService } from "../google/google-match.service";
import { MailOrganizationModule } from "../mail-organization/mail-organization.module";
import { MailPushModule } from "../mail-push/mail-push.module";
import { MailAutoReplyModule } from "../mail-settings/mail-auto-reply.module";
import { CustomerFilingAdviceRouter } from "./customer-filing-advice.router";
import { CustomerFilingAdviceService } from "./customer-filing-advice.service";
import { MailCustomerRouter } from "./mail-customer.router";
import { MailCustomerService } from "./mail-customer.service";
import { MailIngestionService } from "./mail-ingestion.service";
import { MailLeadIntakeService } from "./mail-lead-intake.service";
import { MailReadReceiptService } from "./mail-read-receipt.service";
import { WebsiteInquiryCapture } from "./website-inquiry-capture";
import { WebsiteInquiryRouter } from "./website-inquiry.router";
import { WebsiteInquiryService } from "./website-inquiry.service";
import { MailSharingRouter } from "./mail-sharing.router";
import { MailSharingService } from "./mail-sharing.service";

@Module({
	imports: [
		AgentModule,
		CompaniesModule,
		MailOrganizationModule,
		MailAutoReplyModule,
		MailPushModule,
	],
	providers: [
		WebsiteInquiryCapture,
		WebsiteInquiryService,
		WebsiteInquiryRouter,
		MailCustomerService,
		MailCustomerRouter,
		CustomerFilingAdviceService,
		CustomerFilingAdviceRouter,
		GoogleMatchService,
		MailIngestionService,
		MailReadReceiptService,
		MailLeadIntakeService,
		MailSharingService,
		MailSharingRouter,
	],
	exports: [GoogleMatchService, MailIngestionService, MailLeadIntakeService],
})
export class MailModule {}
