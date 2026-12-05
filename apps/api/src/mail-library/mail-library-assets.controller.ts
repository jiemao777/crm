import type { auth } from "@crm/auth";
import {
	Controller,
	Get,
	Header,
	Param,
	Res,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import type { Response } from "express";
import { sendMailFile } from "../mail/send-mail-file";
import { MailLibraryService } from "./mail-library.service";
import { SalesGuideService } from "./sales-guide.service";

@Controller("api/mail/library/assets")
export class MailLibraryAssetsController {
	constructor(
		private readonly library: MailLibraryService,
		private readonly guide: SalesGuideService,
	) {}
	@Get("guide-import-template")
	@Header("Cache-Control", "private, no-store")
	async guideTemplate(
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		sendMailFile(
			await this.guide.importTemplate(session.user.id),
			response,
			false,
		);
	}
	@Get("guide/:id")
	@Header("Cache-Control", "private, no-store")
	async document(
		@Param("id") id: string,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		sendMailFile(
			await this.guide.download(id, session.user.id),
			response,
			false,
		);
	}
	@Get(":assetId")
	@Header("Cache-Control", "private, no-store")
	async image(
		@Param("assetId") assetId: string,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const asset = await this.library.asset(assetId, session.user.id);
		sendMailFile(asset, response, true);
	}
}
