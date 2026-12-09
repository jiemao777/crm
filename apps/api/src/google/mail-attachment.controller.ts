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
import { AccessService } from "../access/access.service";
import { sendMailFile } from "../mail/send-mail-file";
import { ConversationService } from "./conversation.service";
import { EmailDraftService } from "./email-draft.service";
import { MailSubordinatesService } from "./mail-subordinates.service";

type CrmSession = UserSession<typeof auth>;
@Controller("api/mail/attachments")
export class MailAttachmentController {
	constructor(
		private readonly conversations: ConversationService,
		private readonly drafts: EmailDraftService,
		private readonly access: AccessService,
		private readonly subordinates: MailSubordinatesService,
	) {}

	@Get("attempt/:attemptId/:attachmentId")
	@Header("Cache-Control", "private, no-store")
	async attemptDownload(
		@Param("attemptId") attemptId: string,
		@Param("attachmentId") attachmentId: string,
		@Session() session: CrmSession | null,
		@Res() response: Response,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		await this.access.assert(session.user.id, "mail", "download");
		const row = await this.drafts.attemptAttachment(
			attemptId,
			attachmentId,
			session.user.id,
		);
		sendMailFile(row, response, false);
	}

	@Get("draft/:draftId/:assetId")
	@Header("Cache-Control", "private, no-store")
	async draftImage(
		@Param("draftId") draftId: string,
		@Param("assetId") assetId: string,
		@Session() session: CrmSession | null,
		@Res() response: Response,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		await this.access.assert(session.user.id, "mail", "read");
		const row = await this.drafts.inlineAsset(
			draftId,
			assetId,
			session.user.id,
		);
		sendMailFile(row, response, true);
	}

	@Get("draft/:draftId/attachment/:attachmentId")
	@Header("Cache-Control", "private, no-store")
	async draftAttachment(
		@Param("draftId") draftId: string,
		@Param("attachmentId") attachmentId: string,
		@Query("preview") preview: string | undefined,
		@Session() session: CrmSession | null,
		@Res() response: Response,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const row = await this.drafts.attachmentContent(
			draftId,
			attachmentId,
			session.user.id,
			preview === "1",
		);
		sendMailFile(row, response, preview === "1");
	}

	@Get("subordinate/:subordinateId/:attachmentId")
	@Header("Cache-Control", "private, no-store")
	async subordinateDownload(
		@Param("subordinateId") subordinateId: string,
		@Param("attachmentId") attachmentId: string,
		@Query("preview") preview: string | undefined,
		@Session() session: CrmSession | null,
		@Res() response: Response,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const row = await this.subordinates.attachmentContent(
			session.user.id,
			subordinateId,
			attachmentId,
			preview === "1",
		);
		sendMailFile(row, response, preview === "1");
	}

	@Get("subordinate-attempt/:subordinateId/:attemptId/:attachmentId")
	@Header("Cache-Control", "private, no-store")
	async subordinateAttemptDownload(
		@Param("subordinateId") subordinateId: string,
		@Param("attemptId") attemptId: string,
		@Param("attachmentId") attachmentId: string,
		@Session() session: CrmSession | null,
		@Res() response: Response,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const row = await this.subordinates.failureAttachment(
			session.user.id,
			subordinateId,
			attemptId,
			attachmentId,
		);
		sendMailFile(row, response, false);
	}

	@Get(":attachmentId")
	@Header("Cache-Control", "private, no-store")
	async download(
		@Param("attachmentId") attachmentId: string,
		@Query("preview") preview: string | undefined,
		@Session() session: CrmSession | null,
		@Res() response: Response,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		await this.access.assert(
			session.user.id,
			"mail",
			preview === "1" ? "read" : "download",
		);
		const row = await this.conversations.attachmentContent(
			attachmentId,
			session.user.id,
			preview === "1",
		);
		sendMailFile(row, response, preview === "1");
	}
}
