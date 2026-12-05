import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { SupplierDocumentController } from "./supplier-document.controller";
import { SuppliersRouter } from "./suppliers.router";
import { SuppliersService } from "./suppliers.service";

@Module({
	imports: [TrpcModule],
	controllers: [SupplierDocumentController],
	providers: [SuppliersService, SuppliersRouter],
	exports: [SuppliersService],
})
export class SuppliersModule {}
