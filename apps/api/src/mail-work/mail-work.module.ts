import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { MailWorkRouter } from "./mail-work.router";
import { MailWorkReceiptReconciler } from "./mail-work-receipt-reconciler.service";
import { MailWorkService } from "./mail-work.service";
@Module({
	imports: [TrpcModule],
	providers: [MailWorkService, MailWorkRouter, MailWorkReceiptReconciler],
})
export class MailWorkModule {}
