import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { PurchaseOrdersController } from "./purchase-orders.controller";
import { PurchaseOrdersRouter } from "./purchase-orders.router";
import { PurchaseOrdersService } from "./purchase-orders.service";

@Module({
	imports: [TrpcModule],
	controllers: [PurchaseOrdersController],
	providers: [PurchaseOrdersService, PurchaseOrdersRouter],
})
export class PurchaseOrdersModule {}
