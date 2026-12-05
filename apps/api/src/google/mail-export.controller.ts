import type { auth } from "@crm/auth";
import {
	Controller,
	Get,
	Header,
	Param,
	Query,
	Res,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import type { Response } from "express";
import { sendMailFile } from "../mail/send-mail-file";
import { MailExportService } from "./mail-export.service";

type CrmSession = UserSession<typeof auth>;

@Controller("api/mail/messages")
export class MailExportController {
	constructor(private readonly exports: MailExportService) {}

	@Get(":messageId/eml")
	@Header("Cache-Control", "private, no-store")
	async eml(
		@Param("messageId") messageId: string,
		@Session() session: CrmSession | null,
		@Res() response: Response,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		sendMailFile(
			await this.exports.eml(messageId, session.user.id),
			response,
			false,
		);
	}

	@Get(":messageId/browser-translate")
	@Header("Cache-Control", "private, no-store")
	@Header("Content-Type", "text/html; charset=utf-8")
	@Header(
		"Content-Security-Policy",
		"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
	)
	@Header("Referrer-Policy", "no-referrer")
	async browserTranslate(
		@Param("messageId") messageId: string,
		@Query("subordinateId") subordinateId: string | undefined,
		@Session() session: CrmSession | null,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		return this.exports.browserTranslationView(
			messageId,
			session.user.id,
			subordinateId,
		);
	}
}
