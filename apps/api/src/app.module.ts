import { auth } from "@crm/auth";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AuthModule as BetterAuthModule } from "@thallesp/nestjs-better-auth";
import { AccessModule } from "./access/access.module";
import { AccessHierarchyModule } from "./access-hierarchy/access-hierarchy.module";
import { ActivitiesModule } from "./activities/activities.module";
import { AuthModule } from "./auth/auth.module";
import { BackfillModule } from "./backfill/backfill.module";
import { AppCacheModule } from "./cache/cache.module";
import { CompaniesModule } from "./companies/companies.module";
import { validateEnv } from "./config/env.validation";
import { ContactsModule } from "./contacts/contacts.module";
import { ConversationsModule } from "./conversations/conversations.module";
import { CrmModule } from "./crm/crm.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { DatabaseModule } from "./database/database.module";
import { DealsModule } from "./deals/deals.module";
import { FeedbackModule } from "./feedback/feedback.module";
import { FinanceModule } from "./finance/finance.module";
import { GoogleModule } from "./google/google.module";
import { HealthModule } from "./health/health.module";
import { LoggingModule } from "./logging/logging.module";
import { logAuthRoute } from "./logging/request-logger.middleware";
import { MailAdminModule } from "./mail-admin/mail-admin.module";
import { MailAutomationModule } from "./mail-automation/mail-automation.module";
import { MailImportModule } from "./mail-import/mail-import.module";
import { MailOrganizationModule } from "./mail-organization/mail-organization.module";
import { MailPushModule } from "./mail-push/mail-push.module";
import { MailSettingsModule } from "./mail-settings/mail-settings.module";
import { PartnerReviewsModule } from "./partner-reviews/partner-reviews.module";
import { PaymentRequestsModule } from "./payment-requests/payment-requests.module";
import { PdfToolsModule } from "./pdf-tools/pdf-tools.module";
import { ProductsModule } from "./products/products.module";
import { PurchaseOrdersModule } from "./purchase-orders/purchase-orders.module";
import { QuotationsModule } from "./quotations/quotations.module";
import { ReceiptsModule } from "./receipts/receipts.module";
import { RemindersModule } from "./reminders/reminders.module";
import { SamplesModule } from "./samples/samples.module";
import { SearchModule } from "./search/search.module";
import { SettingsModule } from "./settings/settings.module";
import { ShipmentsModule } from "./shipments/shipments.module";
import { SsoModule } from "./sso/sso.module";
import { SuppliersModule } from "./suppliers/suppliers.module";
import { TrpcModule } from "./trpc/trpc.module";
import { UsersModule } from "./users/users.module";
import { WorkspaceModule } from "./workspace/workspace.module";

@Module({
	imports: [
		LoggingModule,
		ConfigModule.forRoot({
			isGlobal: true,
			cache: true,
			validate: validateEnv,
		}),
		AppCacheModule,
		DatabaseModule,
		AccessModule,
		AccessHierarchyModule,
		CrmModule,
		BetterAuthModule.forRoot({ auth, middleware: logAuthRoute }),
		AuthModule,
		HealthModule,
		TrpcModule,
		UsersModule,
		CompaniesModule,
		ProductsModule,
		SuppliersModule,
		PartnerReviewsModule,
		PurchaseOrdersModule,
		PaymentRequestsModule,
		PdfToolsModule,
		ReceiptsModule,
		SamplesModule,
		FinanceModule,
		ShipmentsModule,
		ContactsModule,
		ConversationsModule,
		DealsModule,
		QuotationsModule,
		FeedbackModule,
		ActivitiesModule,
		DashboardModule,
		RemindersModule,
		SearchModule,
		GoogleModule,
		MailAdminModule,
		MailSettingsModule,
		MailPushModule,
		MailOrganizationModule,
		MailAutomationModule,
		MailImportModule,
		SettingsModule,
		WorkspaceModule,
		SsoModule,
		BackfillModule,
	],
})
export class AppModule {}
