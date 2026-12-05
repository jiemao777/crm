import type { auth } from "@crm/auth";
import {
	Controller,
	Get,
	Header,
	Query,
	Res,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import type { Response } from "express";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { MailGoogleOAuthService } from "./mail-google-oauth.service";

@Controller("api/mail-accounts/google")
export class MailGoogleOAuthController {
	constructor(
		private readonly oauth: MailGoogleOAuthService,
		private readonly access: AccessService,
	) {}

	@Get("callback")
	@Header("Cache-Control", "private, no-store")
	@Header("Referrer-Policy", "no-referrer")
	async callback(
		@Query() query: { state?: string; code?: string; error?: string },
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		if (!session?.user?.id || !session.session.id)
			throw new UnauthorizedException();
		const context = await this.access.requestContext(
			session.user.id,
			"mailAccounts.startGoogle",
			true,
		);
		const operation = () =>
			this.oauth.complete(session.user.id, session.session.id, query);
		const result = context
			? await withAccess(context, operation)
			: await operation();
		response.redirect(303, result.redirectUrl);
	}
}
