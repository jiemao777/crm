import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { PaymentRequestDocumentController } from "./payment-request-document.controller";
import { PaymentRequestsRouter } from "./payment-requests.router";
import { PaymentRequestsService } from "./payment-requests.service";

@Module({
	imports: [TrpcModule],
	controllers: [PaymentRequestDocumentController],
	providers: [PaymentRequestsService, PaymentRequestsRouter],
})
export class PaymentRequestsModule {}
