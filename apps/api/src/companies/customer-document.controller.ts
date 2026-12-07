import { pipeline } from "node:stream/promises";
import type { auth } from "@crm/auth";
import {
	BadRequestException,
	Body,
	ConflictException,
	Controller,
	Delete,
	Get,
	Header,
	HttpCode,
	Param,
	Post,
	Query,
	Res,
	ServiceUnavailableException,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import type { Response } from "express";
import { z } from "zod";
import { setMailFileHeaders } from "../mail/send-mail-file";
import { withVerifiedCustomerDocumentBundle } from "./customer-document-bundle";
import {
	isMissingDocumentFile,
	withVerifiedCustomerDocumentDownload,
} from "./customer-document-download";
import { customerDocumentStorageRoot } from "./customer-document-storage";
import {
	customerDocumentBundleInput,
	customerDocumentIdInput,
} from "./customer-documents.contracts";
import { CustomerDocumentsService } from "./customer-documents.service";

@Controller("api/customer-documents")
export class CustomerDocumentController {
	constructor(private readonly documents: CustomerDocumentsService) {}

	@Post("private/:companyId/download-bundle")
	@HttpCode(200)
	@Header("Cache-Control", "private, no-store")
	async privateBundle(
		@Param("companyId") companyId: string,
		@Body() body: unknown,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		return this.downloadBundle(companyId, body, session, response, false);
	}

	@Post("public/:companyId/download-bundle")
	@HttpCode(200)
	@Header("Cache-Control", "private, no-store")
	async publicBundle(
		@Param("companyId") companyId: string,
		@Body() body: unknown,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		return this.downloadBundle(companyId, body, session, response, true);
	}

	private async downloadBundle(
		companyId: string,
		body: unknown,
		session: UserSession<typeof auth> | null,
		response: Response,
		publicPool: boolean,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const selection = z
			.object({ documents: customerDocumentBundleInput.shape.documents })
			.strict()
			.safeParse(body);
		const parsed = customerDocumentBundleInput.safeParse(
			selection.success
				? { companyId, documents: selection.data.documents }
				: null,
		);
		if (!parsed.success)
			throw new BadRequestException("需要有效的文档选择及版本");
		const input = parsed.data;
		const rows = await this.documents.documentsForBundle(
			session.user.id,
			input,
			publicPool,
		);
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("客户文档存储尚未配置");
		const cancellation = new AbortController();
		const disconnected = () => {
			if (!response.writableFinished)
				cancellation.abort(new Error("Document bundle download disconnected"));
		};
		response.req?.once("aborted", disconnected);
		response.once("close", disconnected);
		if (response.destroyed || response.req?.aborted) disconnected();
		try {
			return await withVerifiedCustomerDocumentBundle(
				root,
				rows,
				async () => {
					const currentRows = await this.documents.documentsForBundle(
						session.user.id,
						input,
						publicPool,
					);
					for (const [index, row] of rows.entries()) {
						const current = currentRows[index];
						if (!current) throw new ConflictException("文档已变更，请重新下载");
						if (
							current.version !== row.version ||
							current.storageKey !== row.storageKey ||
							current.sha256 !== row.sha256 ||
							current.byteSize !== row.byteSize ||
							current.name !== row.name
						)
							throw new ConflictException("文档已变更，请重新下载");
					}
				},
				async (stream, size) => {
					setMailFileHeaders(
						{ filename: "客户文档.zip", mimeType: "application/zip", size },
						response,
						false,
					);
					await pipeline(stream, response, { signal: cancellation.signal });
				},
				cancellation.signal,
			);
		} catch (error) {
			if (isMissingDocumentFile(error))
				throw new ConflictException("文档文件已不可用，请刷新文档列表后重试");
			throw error;
		} finally {
			response.req?.removeListener("aborted", disconnected);
			response.removeListener("close", disconnected);
		}
	}

	@Delete("private/:companyId/:documentId")
	@Header("Cache-Control", "private, no-store")
	async privateDelete(
		@Param("companyId") companyId: string,
		@Param("documentId") documentId: string,
		@Body() body: unknown,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.deleteDocument(companyId, documentId, body, session, false);
	}

	@Delete("public/:companyId/:documentId")
	@Header("Cache-Control", "private, no-store")
	async publicDelete(
		@Param("companyId") companyId: string,
		@Param("documentId") documentId: string,
		@Body() body: unknown,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.deleteDocument(companyId, documentId, body, session, true);
	}

	private async deleteDocument(
		companyId: string,
		documentId: string,
		body: unknown,
		session: UserSession<typeof auth> | null,
		publicPool: boolean,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const identifiers = customerDocumentIdInput.safeParse({
			companyId,
			documentId,
		});
		if (!identifiers.success)
			throw new BadRequestException("需要有效的客户和文件标识");
		const parsed = z
			.object({ version: z.number().int().positive().max(2147483646) })
			.strict()
			.safeParse(body);
		if (!parsed.success) throw new BadRequestException("需要有效的文件版本");
		const input = parsed.data;
		if (!customerDocumentStorageRoot())
			throw new ServiceUnavailableException("客户文档存储尚未配置");
		const target = await this.documents.beginDeletion(
			session.user.id,
			{ ...identifiers.data, version: input.version },
			publicPool,
		);
		return this.documents.finishReservedDeletion(target);
	}

	@Get("private/:companyId/:documentId")
	@Header("Cache-Control", "private, no-store")
	async privateDownload(
		@Param("companyId") companyId: string,
		@Param("documentId") documentId: string,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
		@Query("preview") preview?: unknown,
	) {
		return this.download(
			companyId,
			documentId,
			preview === "1",
			session,
			response,
			false,
		);
	}

	@Get("public/:companyId/:documentId")
	@Header("Cache-Control", "private, no-store")
	async publicDownload(
		@Param("companyId") companyId: string,
		@Param("documentId") documentId: string,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
		@Query("preview") preview?: unknown,
	) {
		return this.download(
			companyId,
			documentId,
			preview === "1",
			session,
			response,
			true,
		);
	}

	private async download(
		companyId: string,
		documentId: string,
		preview: boolean,
		session: UserSession<typeof auth> | null,
		response: Response,
		publicPool: boolean,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const parsed = customerDocumentIdInput.safeParse({ companyId, documentId });
		if (!parsed.success)
			throw new BadRequestException("需要有效的客户和文件标识");
		const target = parsed.data;
		const row = await this.documents.documentForOperation(
			session.user.id,
			target,
			"download",
			publicPool,
		);
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("客户文档存储尚未配置");
		const cancellation = new AbortController();
		const disconnected = () => {
			if (!response.writableFinished)
				cancellation.abort(new Error("Document download disconnected"));
		};
		response.req?.once("aborted", disconnected);
		response.once("close", disconnected);
		if (response.destroyed || response.req?.aborted) disconnected();
		try {
			return await withVerifiedCustomerDocumentDownload(
				root,
				row.storageKey,
				row,
				async (stream, size) => {
					const current = await this.documents.documentForOperation(
						session.user.id,
						target,
						"download",
						publicPool,
					);
					cancellation.signal.throwIfAborted();
					if (
						current.version !== row.version ||
						current.storageKey !== row.storageKey ||
						current.sha256 !== row.sha256 ||
						current.byteSize !== row.byteSize
					)
						throw new ConflictException("文档已变更，请重新下载");
					setMailFileHeaders(
						{
							filename: current.name,
							mimeType: current.contentType,
							size,
						},
						response,
						preview,
					);
					await pipeline(stream, response, { signal: cancellation.signal });
				},
				cancellation.signal,
			);
		} catch (error) {
			if (isMissingDocumentFile(error))
				throw new ConflictException("文档文件已不可用，请刷新文档列表后重试");
			throw error;
		} finally {
			response.req?.removeListener("aborted", disconnected);
			response.removeListener("close", disconnected);
		}
	}
}
