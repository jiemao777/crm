import { Module } from "@nestjs/common";
import { DealsModule } from "../deals/deals.module";
import { TrpcModule } from "../trpc/trpc.module";
import { ExcelQuotationController } from "./excel-quotation.controller";
import { ExcelQuotationFiles } from "./excel-quotation-files.service";
import { MailQuotationService } from "./mail-quotation.service";
import { QuotationsRouter } from "./quotations.router";
import { QuotationsService } from "./quotations.service";

@Module({
	imports: [TrpcModule, DealsModule],
	controllers: [ExcelQuotationController],
	providers: [
		MailQuotationService,
		ExcelQuotationFiles,
		QuotationsRouter,
		QuotationsService,
	],
})
export class QuotationsModule {}
