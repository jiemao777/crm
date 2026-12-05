import { Module } from "@nestjs/common";
import { ZohoCredentialsService } from "./zoho-credentials.service";
import { ZohoSmtpService } from "./zoho-smtp.service";

@Module({
	providers: [ZohoCredentialsService, ZohoSmtpService],
	exports: [ZohoCredentialsService, ZohoSmtpService],
})
export class MailTransportModule {}
