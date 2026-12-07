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
	Query,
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
import { PaymentRequestsService } from "./payment-requests.service";

const MAX_BYTES = 64 * 1024 * 1024;
const id = z.string().trim().min(1).max(200);
const target = z.object({ id });
const file = z.object({ id, documentId: id });

@Controller("api/payment-request-documents")
export class PaymentRequestDocumentController {
	constructor(
		@Inject(PaymentRequestsService)
		private readonly requests: PaymentRequestsService,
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
		if (!parsed.success) throw new BadRequestException("请款单编号无效");
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("附件存储尚未配置");
		await this.requests.authorizeDocumentWrite(session.user.id, parsed.data.id);
		const cancellation = new AbortController();
		const disconnected = () =>
			cancellation.abort(new Error("Document upload disconnected"));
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
						"文件上传中断、格式无效或超过 64 MiB 上限",
					);
				throw error;
			}
			try {
				if (cancellation.signal.aborted)
					throw new BadRequestException("文件上传已取消");
				return await this.requests.addDocument(
					session.user.id,
					parsed.data.id,
					stored,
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

	@Get(":id/:documentId")
	async download(
		@Param() params: unknown,
		@Query("preview") preview: unknown,
		@Res() response: Response,
		@Session() session: UserSession<typeof auth> | null,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const parsed = file.safeParse(params);
		if (!parsed.success) throw new BadRequestException("附件编号无效");
		const { id: requestId, documentId } = parsed.data;
		const document = await this.requests.document(
			session.user.id,
			requestId,
			documentId,
		);
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("附件存储尚未配置");
		try {
			await withVerifiedCustomerDocumentDownload(
				root,
				document.storageKey,
				document,
				async (stream, size) => {
					await this.requests.document(session.user.id, requestId, documentId);
					setMailFileHeaders(
						{ filename: document.name, mimeType: document.mimeType, size },
						response,
						preview === "1",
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
				throw new NotFoundException("附件文件不存在");
			throw error;
		}
	}
}
