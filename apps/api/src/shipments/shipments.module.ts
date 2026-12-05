import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { LogisticsService } from "./logistics.service";
import { ShipmentsRouter } from "./shipments.router";
import { ShipmentsService } from "./shipments.service";

@Module({
	imports: [TrpcModule],
	providers: [ShipmentsService, LogisticsService, ShipmentsRouter],
	exports: [ShipmentsService, LogisticsService],
})
export class ShipmentsModule {}
