import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { ProductCatalogService } from "./product-catalog.service";
import { ProductConfigurationService } from "./product-configuration.service";
import { ProductImageController } from "./product-image.controller";
import { ProductsRouter } from "./products.router";

@Module({
	imports: [TrpcModule],
	controllers: [ProductImageController],
	providers: [
		ProductCatalogService,
		ProductConfigurationService,
		ProductsRouter,
	],
})
export class ProductsModule {}
