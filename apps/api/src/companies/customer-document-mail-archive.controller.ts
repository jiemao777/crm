import { auth } from "@crm/auth";
import {
	BadRequestException,
	Body,
	Controller,
	Header,
	Param,
	Post,
	Req,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import { fromNodeHeaders } from "better-auth/node";
import type { Request } from "express";
import { CustomerDocumentMailArchiveService } from "./customer-document-mail-archive.service";
import { customerDocumentMailArchiveInput } from "./customer-documents.contracts";

@Controller("api/customer-documents")
export class CustomerDocumentMailArchiveController {
	constructor(private readonly archives: CustomerDocumentMailArchiveService) {}

	@Post("private/:companyId/archive-mail")
	@Header("Cache-Control", "private, no-store")
	privateArchive(
		@Param("companyId") companyId: string,
		@Body() body: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.archive(companyId, body, request, session, false);
	}

	@Post("public/:companyId/archive-mail")
	@Header("Cache-Control", "private, no-store")
	publicArchive(
		@Param("companyId") companyId: string,
		@Body() body: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.archive(companyId, body, request, session, true);
	}

	private async archive(
		companyId: string,
		body: unknown,
		request: Request,
		session: UserSession<typeof auth> | null,
		publicPool: boolean,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const current = await auth.api.getSession({
			headers: fromNodeHeaders(request.headers),
			query: { disableCookieCache: true },
		});
		if (
			!current ||
			current.user.id !== session.user.id ||
			current.session.id !== session.session.id
		)
			throw new UnauthorizedException();
		const parsedBody = customerDocumentMailArchiveInput
			.omit({ companyId: true })
			.safeParse(body);
		const input = parsedBody.success
			? customerDocumentMailArchiveInput.safeParse({
					...parsedBody.data,
					companyId,
				})
			: null;
		if (!input?.success)
			throw new BadRequestException("需要有效的客户、目录及邮件附件标识");
		return this.archives.archive(session.user.id, input.data, publicPool);
	}
}
