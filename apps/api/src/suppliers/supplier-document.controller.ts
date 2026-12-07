import { pipeline } from "node:stream/promises";
import { auth } from "@crm/auth";
import {
	BadRequestException,
	Controller,
	Get,
	Inject,
	NotFoundException,
	Param,
	Req,
	Res,
	ServiceUnavailableException,
	UnauthorizedException,
} from "@nestjs/common";
import { fromNodeHeaders } from "better-auth/node";
import type { Request, Response } from "express";
import { withVerifiedCustomerDocumentDownload } from "../companies/customer-document-download";
import { customerDocumentStorageRoot } from "../companies/customer-document-storage";
import { setMailFileHeaders } from "../mail/send-mail-file";
import { supplierAccountNumberInput } from "./suppliers.contracts";
import { SuppliersService } from "./suppliers.service";

@Controller("api/supplier-documents")
export class SupplierDocumentController {
	constructor(
		@Inject(SuppliersService) private readonly suppliers: SuppliersService,
	) {}

	@Get(":supplierId/:id")
	async download(
		@Param() params: unknown,
		@Req() request: Request,
		@Res() response: Response,
	) {
		const session = await auth.api.getSession({
			headers: fromNodeHeaders(request.headers),
			query: { disableCookieCache: true },
		});
		if (!session) throw new UnauthorizedException();
		const parsed = supplierAccountNumberInput.safeParse(params);
		if (!parsed.success) throw new BadRequestException("供应商附件编号无效");
		const { supplierId, id } = parsed.data;
		const document = await this.suppliers.document(
			session.user.id,
			supplierId,
			id,
		);
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("附件存储尚未配置");
		try {
			await withVerifiedCustomerDocumentDownload(
				root,
				document.storageKey,
				document,
				async (stream, size) => {
					await this.suppliers.document(session.user.id, supplierId, id);
					setMailFileHeaders(
						{ filename: document.name, mimeType: document.mimeType, size },
						response,
						request.query.preview === "1",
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
