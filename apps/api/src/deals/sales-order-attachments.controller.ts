import type { auth } from "@crm/auth";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	BadRequestException,
	ConflictException,
	Controller,
	Delete,
	Get,
	Header,
	Headers,
	Param,
	Post,
	Query,
	Req,
	ServiceUnavailableException,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import type { Request } from "express";
import {
	customerDocumentStorageRoot,
	deleteCustomerDocumentStorage,
} from "../companies/customer-document-storage";
import { receiveCustomerDocumentUpload } from "../companies/customer-document-upload";
import { CustomerDocumentUploadRejectedException } from "../companies/customer-document-upload-transaction";
import { SalesOrderAttachmentsService } from "./sales-order-attachments.service";

function userId(session: UserSession<typeof auth> | null) {
	if (!session?.user?.id) throw new UnauthorizedException();
	return session.user.id;
}

@Controller("api/order-attachments/:orderId")
export class SalesOrderAttachmentsController {
	constructor(private readonly attachments: SalesOrderAttachmentsService) {}

	@Get()
	@Header("Cache-Control", "private, no-store")
	list(
		@Param("orderId") orderId: string,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.attachments.list(userId(session), orderId);
	}

	@Post()
	@Header("Cache-Control", "private, no-store")
	async upload(
		@Param("orderId") orderId: string,
		@Headers("x-order-attachment") action: string | undefined,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const actor = userId(session);
		if (action !== "upload") throw new BadRequestException("无效的附件请求");
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("客户文档存储尚未配置");
		const companyId = await this.attachments.uploadTarget(actor, orderId);
		const cancellation = new AbortController();
		const aborted = () => cancellation.abort();
		request.once("aborted", aborted);
		if (request.aborted) aborted();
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
						/^(Upload |Document exceeds|Document upload|Invalid document filename|Unexpected end of form|Multipart:|Missing Content-Type|Unsupported content type)/.test(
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
				return await this.attachments.commit(actor, orderId, companyId, file);
			} catch (error) {
				if (error instanceof CustomerDocumentUploadRejectedException) {
					await deleteCustomerDocumentStorage(root, file.storageKey);
					throw error;
				}
				const receipt = await this.attachments.receipt(
					actor,
					orderId,
					companyId,
					file,
				);
				if (receipt) return receipt;
				await deleteCustomerDocumentStorage(root, file.storageKey);
				if (isTransactionWriteConflict(error))
					throw new ConflictException("订单已更新，请刷新后重试");
				throw error;
			}
		} finally {
			request.removeListener("aborted", aborted);
		}
	}

	@Delete(":id")
	@Header("Cache-Control", "private, no-store")
	remove(
		@Param("orderId") orderId: string,
		@Param("id") id: string,
		@Query("version") rawVersion: unknown,
		@Headers("x-order-attachment") action: string | undefined,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const actor = userId(session);
		const version =
			typeof rawVersion === "string" && /^\d+$/.test(rawVersion)
				? Number(rawVersion)
				: NaN;
		if (
			action !== "delete" ||
			!Number.isSafeInteger(version) ||
			version < 1 ||
			version >= 2147483647
		)
			throw new BadRequestException("无效的附件版本");
		return this.attachments.remove(actor, orderId, id, version);
	}
}
