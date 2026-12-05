import { Module } from "@nestjs/common";
import { AccessModule } from "../access/access.module";
import { TrpcModule } from "../trpc/trpc.module";
import { MailOrganizationRouter } from "./mail-organization.router";
import { MailOrganizationService } from "./mail-organization.service";

@Module({
	imports: [AccessModule, TrpcModule],
	providers: [MailOrganizationService, MailOrganizationRouter],
	exports: [MailOrganizationService],
})
export class MailOrganizationModule {}
