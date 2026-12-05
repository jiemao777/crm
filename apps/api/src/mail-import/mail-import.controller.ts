import type { auth } from "@crm/auth";
import {
	BadRequestException,
	Controller,
	Post,
	Query,
	Req,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import type { Request } from "express";
import { mailImportOptions } from "./mail-import.contracts";
import { MailImportService } from "./mail-import.service";

@Controller("api/mail/imports")
export class MailImportController {
	constructor(private readonly imports: MailImportService) {}
	@Post("upload")
	async upload(
		@Session() session: UserSession<typeof auth> | null,
		@Req() request: Request,
		@Query("options") options?: string,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		let input: unknown;
		try {
			input = options ? JSON.parse(options) : {};
		} catch {
			throw new BadRequestException("Invalid import settings.");
		}
		const parsed = mailImportOptions.safeParse(input);
		if (!parsed.success)
			throw new BadRequestException("Invalid import settings.");
		return this.imports.upload(
			session.user.id,
			request,
			request.headers,
			parsed.data,
		);
	}
}
