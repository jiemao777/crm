import { Module } from "@nestjs/common";
import { AccessModule } from "../access/access.module";
import { MailModule } from "../mail/mail.module";
import { TrpcModule } from "../trpc/trpc.module";
import { MailImportController } from "./mail-import.controller";
import { MailImportRouter } from "./mail-import.router";
import { MailImportService } from "./mail-import.service";

@Module({
	imports: [AccessModule, MailModule, TrpcModule],
	controllers: [MailImportController],
	providers: [MailImportService, MailImportRouter],
	exports: [MailImportService],
})
export class MailImportModule {}
