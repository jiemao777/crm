import { Module } from "@nestjs/common";
import { ActivitiesModule } from "../activities/activities.module";
import { AgentModule } from "../agent/agent.module";
import { CompaniesModule } from "../companies/companies.module";
import { MailModule } from "../mail/mail.module";
import { MailAccountsRouter } from "../mail-accounts/mail-accounts.router";
import { MailAccountsService } from "../mail-accounts/mail-accounts.service";
import { MailGoogleOAuthController } from "../mail-accounts/mail-google-oauth.controller";
import { MailGoogleOAuthService } from "../mail-accounts/mail-google-oauth.service";
import { MailContactsRouter } from "../mail-contacts/mail-contacts.router";
import { MailContactsService } from "../mail-contacts/mail-contacts.service";
import { MailLibraryModule } from "../mail-library/mail-library.module";
import { MailOrganizationModule } from "../mail-organization/mail-organization.module";
import { MailSettingsModule } from "../mail-settings/mail-settings.module";
import { MailWorkModule } from "../mail-work/mail-work.module";
import { SettingsModule } from "../settings/settings.module";
import { TrpcModule } from "../trpc/trpc.module";
import { MailTransportModule } from "../zoho/mail-transport.module";
import { ZohoMailService } from "../zoho/zoho-mail.service";
import { CalendarClient } from "./calendar.client";
import { CalendarSyncService } from "./calendar-sync.service";
import { ConversationService } from "./conversation.service";
import { CrmAssistantRouter } from "./crm-assistant.router";
import { CrmAssistantService } from "./crm-assistant.service";
import { CrmAssistantSetupService } from "./crm-assistant-setup.service";
import { EmailDraftService } from "./email-draft.service";
import { GmailClient } from "./gmail.client";
import { GmailSyncService } from "./gmail-sync.service";
import { GoogleRouter } from "./google.router";
import { GoogleApiClient } from "./google-api.client";
import { GoogleConnectionService } from "./google-connection.service";
import { GoogleSyncService } from "./google-sync.service";
import { GoogleTokenService } from "./google-token.service";
import { LocalSyncSchedulerService } from "./local-sync-scheduler.service";
import { MailAttachmentController } from "./mail-attachment.controller";
import { MailComposeService } from "./mail-compose.service";
import { MailExportController } from "./mail-export.controller";
import { MailExportService } from "./mail-export.service";
import { MailInquiryService } from "./mail-inquiry.service";
import { MailPurgeService } from "./mail-purge.service";
import { MailSubordinatesRouter } from "./mail-subordinates.router";
import { MailSubordinatesService } from "./mail-subordinates.service";
import { ProviderDraftSyncService } from "./provider-draft-sync.service";
import { SyncController } from "./sync.controller";
import { SyncStateService } from "./sync-state.service";
import { ZohoConnectionService } from "./zoho-connection.service";

@Module({
	imports: [
		MailTransportModule,
		TrpcModule,
		AgentModule,
		ActivitiesModule,
		CompaniesModule,
		MailModule,
		MailLibraryModule,
		MailWorkModule,
		MailOrganizationModule,
		MailSettingsModule,
		SettingsModule,
	],
	controllers: [
		SyncController,
		MailAttachmentController,
		MailExportController,
		MailGoogleOAuthController,
	],
	providers: [
		MailContactsService,
		MailContactsRouter,
		GoogleApiClient,
		GoogleTokenService,
		SyncStateService,
		CalendarClient,
		CalendarSyncService,
		GmailClient,
		GmailSyncService,
		GoogleSyncService,
		LocalSyncSchedulerService,
		GoogleConnectionService,
		ZohoMailService,
		ZohoConnectionService,
		ConversationService,
		CrmAssistantService,
		CrmAssistantRouter,
		CrmAssistantSetupService,
		MailInquiryService,
		EmailDraftService,
		ProviderDraftSyncService,
		MailComposeService,
		GoogleRouter,
		MailSubordinatesService,
		MailPurgeService,
		MailExportService,
		MailSubordinatesRouter,
		MailAccountsService,
		MailAccountsRouter,
		MailGoogleOAuthService,
	],
	exports: [
		GoogleSyncService,
		GoogleConnectionService,
		EmailDraftService,
		MailAccountsService,
	],
})
export class GoogleModule {}
