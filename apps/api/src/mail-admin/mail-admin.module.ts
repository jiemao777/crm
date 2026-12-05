import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { MailAdminRouter } from "./mail-admin.router";
import { MailAdminService } from "./mail-admin.service";

@Module({
	imports: [TrpcModule],
	providers: [MailAdminRouter, MailAdminService],
})
export class MailAdminModule {}
