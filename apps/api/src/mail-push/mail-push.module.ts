import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { MailPushRouter } from "./mail-push.router";
import { MailPushService } from "./mail-push.service";
import { MailPushTransport } from "./mail-push.transport";

@Module({
	imports: [TrpcModule],
	providers: [MailPushService, MailPushTransport, MailPushRouter],
	exports: [MailPushService],
})
export class MailPushModule {}
