import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { MailLibraryRouter } from "./mail-library.router";
import { MailLibraryService } from "./mail-library.service";
import { MailLibraryAssetsController } from "./mail-library-assets.controller";
import { SalesGuideService } from "./sales-guide.service";

@Module({
	imports: [TrpcModule],
	controllers: [MailLibraryAssetsController],
	providers: [MailLibraryService, MailLibraryRouter, SalesGuideService],
	exports: [MailLibraryService],
})
export class MailLibraryModule {}
