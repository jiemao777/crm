import {
	Controller,
	Get,
	Header,
	Inject,
	Param,
	Req,
	Res,
} from "@nestjs/common";
import { AllowAnonymous } from "@thallesp/nestjs-better-auth";
import type { Request, Response } from "express";
import { MailTrackingService } from "./mail-tracking.service";

const PIXEL = Buffer.from(
	"R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
	"base64",
);

@Controller("api/mail-tracking")
export class MailTrackingController {
	constructor(
		@Inject(MailTrackingService) private readonly tracking: MailTrackingService,
	) {}

	@Get("open/:token.gif")
	@AllowAnonymous()
	@Header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
	async opened(
		@Param("token") token: string,
		@Req() request: Request,
		@Res() response: Response,
	) {
		try {
			await this.tracking.opened(token, request.ip);
		} catch {}
		response.type("image/gif").send(PIXEL);
	}
}
