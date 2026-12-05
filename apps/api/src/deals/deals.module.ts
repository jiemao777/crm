import { Module } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module";
import { QuotationFxAlertService } from "../quotations/quotation-fx-alert.service";
import { ShipmentsModule } from "../shipments/shipments.module";
import { TrpcModule } from "../trpc/trpc.module";
import { DealsRouter } from "./deals.router";
import { DealsService } from "./deals.service";
import {
	ExchangeRateSyncScheduler,
	ExchangeRateSyncService,
} from "./exchange-rate-sync.service";
import { ExchangeRatesRouter } from "./exchange-rates.router";
import { ExchangeRatesService } from "./exchange-rates.service";
import { FumengTradeAttachmentsController } from "./fumeng-trade-attachments.controller";
import { FundAccountsRouter } from "./fund-accounts.router";
import { FundAccountsService } from "./fund-accounts.service";
import { OrderFeeItemsRouter } from "./order-fee-items.router";
import { OrderFeeItemsService } from "./order-fee-items.service";
import { SalesOrderAttachmentsController } from "./sales-order-attachments.controller";
import { SalesOrderAttachmentsService } from "./sales-order-attachments.service";
import { SalesOrderDocumentGenerationController } from "./sales-order-document-generation.controller";
import { SalesOrderDocumentGenerationService } from "./sales-order-document-generation.service";
import { SalesOrderDocumentTemplatesController } from "./sales-order-document-templates.controller";
import { SalesOrderDocumentTemplatesService } from "./sales-order-document-templates.service";
import { SalesOrderSettingsRouter } from "./sales-order-settings.router";
import { SalesOrderSettingsService } from "./sales-order-settings.service";
import { SalesOrderWorkflowService } from "./sales-order-workflow.service";

@Module({
	imports: [TrpcModule, AgentModule, ShipmentsModule],
	controllers: [
		SalesOrderAttachmentsController,
		SalesOrderDocumentTemplatesController,
		SalesOrderDocumentGenerationController,
		FumengTradeAttachmentsController,
	],
	providers: [
		SalesOrderAttachmentsService,
		DealsService,
		DealsRouter,
		ExchangeRatesRouter,
		ExchangeRatesService,
		ExchangeRateSyncService,
		ExchangeRateSyncScheduler,
		QuotationFxAlertService,
		FundAccountsRouter,
		FundAccountsService,
		OrderFeeItemsRouter,
		OrderFeeItemsService,
		SalesOrderSettingsRouter,
		SalesOrderSettingsService,
		SalesOrderWorkflowService,
		SalesOrderDocumentTemplatesService,
		SalesOrderDocumentGenerationService,
	],
	exports: [DealsService],
})
export class DealsModule {}
