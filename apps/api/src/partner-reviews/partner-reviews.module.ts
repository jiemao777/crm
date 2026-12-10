import { PartnerAttachmentController } from "./partner-attachment.controller";
import { Module } from "@nestjs/common";
import { ShipmentsModule } from "../shipments/shipments.module";
import { SuppliersModule } from "../suppliers/suppliers.module";
import { TrpcModule } from "../trpc/trpc.module";
import { PartnerReviewsRouter } from "./partner-reviews.router";
import { PartnerReviewsService } from "./partner-reviews.service";

@Module({
	imports: [TrpcModule, SuppliersModule, ShipmentsModule],
	controllers: [PartnerAttachmentController],
	providers: [PartnerReviewsRouter, PartnerReviewsService],
})
export class PartnerReviewsModule {}
