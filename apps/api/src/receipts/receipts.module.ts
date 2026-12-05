import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { ReceiptsRouter } from "./receipts.router";
import { ReceiptsService } from "./receipts.service";

@Module({
	imports: [TrpcModule],
	providers: [ReceiptsService, ReceiptsRouter],
})
export class ReceiptsModule {}
