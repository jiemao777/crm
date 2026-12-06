import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { MailWorkRouter } from "./mail-work.router";
import { MailWorkService } from "./mail-work.service";
import { MailWorkReceiptReconciler } from "./mail-work-receipt-reconciler.service";
@Module({
	imports: [TrpcModule],
	providers: [MailWorkService, MailWorkRouter, MailWorkReceiptReconciler],
})
export class MailWorkModule {}
