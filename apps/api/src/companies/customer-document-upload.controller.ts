import type { auth } from "@crm/auth";
import {
	BadRequestException,
	ConflictException,
	Controller,
	Get,
	Header,
	Param,
	Post,
	Query,
	Req,
	ServiceUnavailableException,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import type { Request } from "express";
import { receiveCustomerDocumentFolderUpload } from "./customer-document-folder-upload";
import { customerDocumentRequestAuditId } from "./customer-document-request-receipt";

type RequestReceipt = NonNullable<
	Awaited<ReturnType<CustomerDocumentUploadService["requestReceipt"]>>
>;
type RequestDocument = RequestReceipt["documents"][number];

import {
	customerDocumentStorageRoot,
	deleteCustomerDocumentStorage,
} from "./customer-document-storage";
import { receiveCustomerDocumentUpload } from "./customer-document-upload";
import { CustomerDocumentUploadService } from "./customer-document-upload.service";
import { CustomerDocumentUploadRejectedException } from "./customer-document-upload-transaction";
import { customerDocumentUploadInput } from "./customer-documents.contracts";

@Controller("api/customer-documents")
export class CustomerDocumentUploadController {
	constructor(private readonly uploads: CustomerDocumentUploadService) {}

	private requestId(request: Request, userId: string) {
		const value = request.headers?.["x-customer-upload-request"];
		if (value === undefined) return undefined;
		if (typeof value !== "string")
			throw new BadRequestException("上传请求标识无效");
		customerDocumentRequestAuditId(userId, value);
		return value;
	}

	private requestResult(
		userId: string,
		target: { companyId: string; folderId: string | null },
		publicPool: boolean,
		requestId: string | undefined,
		folder: false,
	): Promise<RequestDocument | null>;
	private requestResult(
		userId: string,
		target: { companyId: string; folderId: string | null },
		publicPool: boolean,
		requestId: string | undefined,
		folder: true,
	): Promise<{ documents: RequestDocument[] } | null>;
	private async requestResult(
		userId: string,
		target: { companyId: string; folderId: string | null },
		publicPool: boolean,
		requestId: string | undefined,
		folder: boolean,
	) {
		if (!requestId) return null;
		const receipt = await this.uploads.requestReceipt(
			userId,
			target,
			requestId,
			publicPool,
		);
		if (!receipt) return null;
		if (receipt.kind !== (folder ? "FOLDER" : "FILE"))
			throw new ConflictException("上传请求类型已变化");
		if (folder) return { documents: receipt.documents };
		const document = receipt.documents[0];
		if (!document) throw new ConflictException("上传回执记录不完整");
		return document;
	}

	@Get("private/:companyId/upload-receipt/:requestId")
	@Header("Cache-Control", "private, no-store")
	privateReceipt(
		@Param("companyId") companyId: string,
		@Param("requestId") requestId: string,
		@Query() query: unknown,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.requestReceipt(companyId, requestId, query, session, false);
	}

	@Get("public/:companyId/upload-receipt/:requestId")
	@Header("Cache-Control", "private, no-store")
	publicReceipt(
		@Param("companyId") companyId: string,
		@Param("requestId") requestId: string,
		@Query() query: unknown,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.requestReceipt(companyId, requestId, query, session, true);
	}

	private async requestReceipt(
		companyId: string,
		requestId: string,
		query: unknown,
		session: UserSession<typeof auth> | null,
		publicPool: boolean,
		stop = false,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		if (!query || typeof query !== "object" || Array.isArray(query))
			throw new BadRequestException("需要有效的上传目录");
		const input = customerDocumentUploadInput.safeParse({
			...query,
			companyId,
		});
		if (!input.success)
			throw new BadRequestException("需要有效的客户和上传目录");
		return stop
			? this.uploads.stopRequest(
					session.user.id,
					input.data,
					requestId,
					publicPool,
				)
			: this.uploads.requestStatus(
					session.user.id,
					input.data,
					requestId,
					publicPool,
				);
	}

	@Post("private/:companyId/upload-receipt/:requestId/stop")
	@Header("Cache-Control", "private, no-store")
	privateStop(
		@Param("companyId") companyId: string,
		@Param("requestId") requestId: string,
		@Query() query: unknown,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.requestReceipt(
			companyId,
			requestId,
			query,
			session,
			false,
			true,
		);
	}

	@Post("public/:companyId/upload-receipt/:requestId/stop")
	@Header("Cache-Control", "private, no-store")
	publicStop(
		@Param("companyId") companyId: string,
		@Param("requestId") requestId: string,
		@Query() query: unknown,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.requestReceipt(
			companyId,
			requestId,
			query,
			session,
			true,
			true,
		);
	}

	@Post("private/:companyId/folder")
	@Header("Cache-Control", "private, no-store")
	privateFolderUpload(
		@Param("companyId") companyId: string,
		@Query() query: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.uploadFolder(companyId, query, request, session, false);
	}

	@Post("public/:companyId/folder")
	@Header("Cache-Control", "private, no-store")
	publicFolderUpload(
		@Param("companyId") companyId: string,
		@Query() query: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.uploadFolder(companyId, query, request, session, true);
	}

	private async uploadFolder(
		companyId: string,
		query: unknown,
		request: Request,
		session: UserSession<typeof auth> | null,
		publicPool: boolean,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const requestId = this.requestId(request, session.user.id);
		if (typeof query !== "object" || query === null || Array.isArray(query))
			throw new BadRequestException("需要有效的上传目录");
		const parsed = customerDocumentUploadInput.safeParse({
			...query,
			companyId,
		});
		if (!parsed.success)
			throw new BadRequestException("需要有效的客户和上传目录");
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("客户文档存储尚未配置");
		const target = await this.uploads.authorize(
			session.user.id,
			parsed.data,
			publicPool,
		);
		const existing = await this.requestResult(
			session.user.id,
			target,
			publicPool,
			requestId,
			true,
		);
		if (existing) return existing;
		const cancellation = new AbortController();
		const disconnected = () =>
			cancellation.abort(new Error("Folder upload disconnected"));
		request.once("aborted", disconnected);
		if (request.aborted) disconnected();
		try {
			let files: Awaited<
				ReturnType<typeof receiveCustomerDocumentFolderUpload>
			>;
			try {
				files = await receiveCustomerDocumentFolderUpload(
					request,
					request.headers,
					root,
					{
						maxFiles: 200,
						maxFileBytes: 64 * 1024 * 1024,
						maxTotalBytes: 256 * 1024 * 1024,
					},
					cancellation.signal,
				);
			} catch (error) {
				if (
					cancellation.signal.aborted ||
					(error instanceof Error &&
						/^(Upload |Document exceeds|Invalid document (relative path|folder path|path segment|folder batch)|Duplicate document paths|Document file and folder paths conflict|Unexpected end of form|Multipart:|Missing Content-Type|Unsupported content type)/.test(
							error.message,
						))
				)
					throw new BadRequestException("文件夹路径、格式或上传大小无效");
				throw error;
			}
			if (cancellation.signal.aborted) {
				await Promise.all(
					files.map((file) =>
						deleteCustomerDocumentStorage(root, file.storageKey),
					),
				);
				throw new BadRequestException("文件夹上传已取消");
			}
			try {
				const documents = await this.uploads.commitFolder(
					session.user.id,
					target,
					files,
					publicPool,
					requestId,
				);
				return { documents };
			} catch (error) {
				if (error instanceof CustomerDocumentUploadRejectedException) {
					await Promise.all(
						files.map((file) =>
							deleteCustomerDocumentStorage(root, file.storageKey),
						),
					);
					const recovered = await this.requestResult(
						session.user.id,
						target,
						publicPool,
						requestId,
						true,
					);
					if (recovered) return recovered;
					throw error;
				}
				const documents = await this.uploads.folderReceipt(
					session.user.id,
					target,
					files,
					publicPool,
				);
				if (documents) return { documents };
				throw error;
			}
		} finally {
			request.removeListener("aborted", disconnected);
		}
	}

	@Post("private/:companyId")
	@Header("Cache-Control", "private, no-store")
	privateUpload(
		@Param("companyId") companyId: string,
		@Query() query: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.upload(companyId, query, request, session, false);
	}

	@Post("public/:companyId")
	@Header("Cache-Control", "private, no-store")
	publicUpload(
		@Param("companyId") companyId: string,
		@Query() query: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.upload(companyId, query, request, session, true);
	}

	private async upload(
		companyId: string,
		query: unknown,
		request: Request,
		session: UserSession<typeof auth> | null,
		publicPool: boolean,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const requestId = this.requestId(request, session.user.id);
		if (typeof query !== "object" || query === null || Array.isArray(query))
			throw new BadRequestException("需要有效的上传目录");
		const parsed = customerDocumentUploadInput.safeParse({
			...query,
			companyId,
		});
		if (!parsed.success)
			throw new BadRequestException("需要有效的客户和上传目录");
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("客户文档存储尚未配置");
		const target = await this.uploads.authorize(
			session.user.id,
			parsed.data,
			publicPool,
		);
		const existing = await this.requestResult(
			session.user.id,
			target,
			publicPool,
			requestId,
			false,
		);
		if (existing) return existing;
		const cancellation = new AbortController();
		const disconnected = () =>
			cancellation.abort(new Error("Document upload disconnected"));
		request.once("aborted", disconnected);
		if (request.aborted) disconnected();
		try {
			let file: Awaited<ReturnType<typeof receiveCustomerDocumentUpload>>;
			try {
				file = await receiveCustomerDocumentUpload(
					request,
					request.headers,
					root,
					64 * 1024 * 1024,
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
			if (cancellation.signal.aborted) {
				await deleteCustomerDocumentStorage(root, file.storageKey);
				throw new BadRequestException("文件上传已取消");
			}
			try {
				return await this.uploads.commit(
					session.user.id,
					target,
					file,
					publicPool,
					requestId,
				);
			} catch (error) {
				if (error instanceof CustomerDocumentUploadRejectedException) {
					await deleteCustomerDocumentStorage(root, file.storageKey);
					const recovered = await this.requestResult(
						session.user.id,
						target,
						publicPool,
						requestId,
						false,
					);
					if (recovered) return recovered;
					throw error;
				}
				const receipt = await this.uploads.receipt(
					session.user.id,
					target,
					file,
					publicPool,
				);
				if (receipt) return receipt;
				throw error;
			}
		} finally {
			request.removeListener("aborted", disconnected);
		}
	}
}
