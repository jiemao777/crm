import { Module } from "@nestjs/common";
import { MailLibraryModule } from "../mail-library/mail-library.module";
import { TrpcModule } from "../trpc/trpc.module";
import { MailAutoReplyModule } from "./mail-auto-reply.module";
import { MailSettingsRouter } from "./mail-settings.router";
import { MailSettingsService } from "./mail-settings.service";

@Module({
	imports: [TrpcModule, MailLibraryModule, MailAutoReplyModule],
	providers: [MailSettingsService, MailSettingsRouter],
	exports: [MailSettingsService],
})
export class MailSettingsModule {}
