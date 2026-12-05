import { pipeline } from "node:stream/promises";
import type { auth } from "@crm/auth";
import {
	BadRequestException,
	Controller,
	Get,
	Header,
	Inject,
	NotFoundException,
	Param,
	Post,
	Req,
	Res,
	ServiceUnavailableException,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import type { Request, Response } from "express";
import { z } from "zod";
import { withVerifiedCustomerDocumentDownload } from "../companies/customer-document-download";
import {
	customerDocumentStorageRoot,
	deleteCustomerDocumentStorage,
} from "../companies/customer-document-storage";
import { receiveCustomerDocumentUpload } from "../companies/customer-document-upload";
import { setMailFileHeaders } from "../mail/send-mail-file";
import { FeedbackService } from "./feedback.service";

const MAX_BYTES = 10 * 1024 * 1024;
const id = z.string().trim().min(1).max(200);
const target = z.object({ id });
const file = z.object({ id, attachmentId: id });

@Controller("api/feedback-attachments")
export class FeedbackAttachmentController {
	constructor(
		@Inject(FeedbackService)
		private readonly feedback: FeedbackService,
	) {}

	@Post(":id")
	@Header("Cache-Control", "private, no-store")
	async upload(
		@Param() params: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const parsed = target.safeParse(params);
		if (!parsed.success) throw new BadRequestException("反馈编号无效");
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("附件存储尚未配置");
		await this.feedback.authorizeAttachmentUpload(
			session.user.id,
			parsed.data.id,
		);
		const cancellation = new AbortController();
		const disconnected = () =>
			cancellation.abort(new Error("Feedback upload disconnected"));
		request.once("aborted", disconnected);
		if (request.aborted) disconnected();
		try {
			let stored: Awaited<ReturnType<typeof receiveCustomerDocumentUpload>>;
			try {
				stored = await receiveCustomerDocumentUpload(
					request,
					request.headers,
					root,
					MAX_BYTES,
					cancellation.signal,
				);
			} catch (error) {
				if (
					cancellation.signal.aborted ||
					(error instanceof Error &&
						/^(Upload |Document exceeds|Invalid document filename|Unexpected end of form|Multipart:|Missing Content-Type|Unsupported content type)/.test(
							error.message,
						))
				)
					throw new BadRequestException(
						"图片上传中断、格式无效或超过 10 MiB 上限",
					);
				throw error;
			}
			try {
				if (cancellation.signal.aborted)
					throw new BadRequestException("图片上传已取消");
				return await this.feedback.addAttachment(
					session.user.id,
					parsed.data.id,
					{
						name: stored.name,
						mimeType: stored.contentType,
						byteSize: stored.byteSize,
						sha256: stored.sha256,
						storageKey: stored.storageKey,
					},
				);
			} catch (error) {
				await deleteCustomerDocumentStorage(root, stored.storageKey).catch(
					() => {},
				);
				throw error;
			}
		} finally {
			request.removeListener("aborted", disconnected);
		}
	}

	@Get(":id/:attachmentId")
	async view(
		@Param() params: unknown,
		@Res() response: Response,
		@Session() session: UserSession<typeof auth> | null,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const parsed = file.safeParse(params);
		if (!parsed.success) throw new BadRequestException("截图编号无效");
		const { id: feedbackId, attachmentId } = parsed.data;
		const document = await this.feedback.attachment(
			session.user.id,
			feedbackId,
			attachmentId,
		);
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("附件存储尚未配置");
		try {
			await withVerifiedCustomerDocumentDownload(
				root,
				document.storageKey,
				{ byteSize: BigInt(document.byteSize), sha256: document.sha256 },
				async (stream, size) => {
					setMailFileHeaders(
						{ filename: document.name, mimeType: document.mimeType, size },
						response,
						true,
					);
					await pipeline(stream, response);
				},
			);
		} catch (error) {
			if (response.headersSent) {
				response.destroy(error instanceof Error ? error : undefined);
				return;
			}
			if (
				error &&
				typeof error === "object" &&
				"code" in error &&
				error.code === "ENOENT"
			)
				throw new NotFoundException("截图文件不存在");
			throw error;
		}
	}
}
