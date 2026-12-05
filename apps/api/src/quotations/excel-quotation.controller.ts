import type { auth } from "@crm/auth";
import type { Db } from "@crm/db";
import {
	BadRequestException,
	Controller,
	Get,
	Header,
	Headers,
	Inject,
	Param,
	Post,
	Query,
	Req,
	Res,
	StreamableFile,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import type { Request, Response } from "express";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { receiveCustomerDocumentUpload } from "../companies/customer-document-upload";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { excelBytesLimit } from "./excel-quotation.contracts";
import {
	ExcelQuotationFiles,
	quotationStorage,
	staging,
} from "./excel-quotation-files.service";

@Controller("api/quotations")
export class ExcelQuotationController {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(ExcelQuotationFiles) private readonly files: ExcelQuotationFiles,
	) {}
	private async scoped<T>(
		session: UserSession<typeof auth> | null,
		mutation: boolean,
		action: (userId: string) => Promise<T>,
	) {
		const id = session?.user?.id;
		if (!id) throw new UnauthorizedException();
		await requireWorkspaceRole(this.db, id);
		const ctx = await new AccessService(this.db).requestContext(
			id,
			mutation ? "quotations.confirmImport" : "quotations.detail",
			mutation,
		);
		return withAccess(ctx, () => action(id));
	}
	@Post("parse-upload")
	@Header("Cache-Control", "private, no-store")
	async upload(
		@Session() session: UserSession<typeof auth> | null,
		@Query("companyId") companyId: string,
		@Headers("x-quotation-upload") intent: string,
		@Req() req: Request,
	) {
		if (intent !== "1" || !companyId)
			throw new BadRequestException("请选择客户并上传 Excel 或 Word 报价文件");
		return this.scoped(session, true, async (actor) => {
			const root = quotationStorage();
			await this.files.writable(actor, companyId);
			const file = await receiveCustomerDocumentUpload(
				req,
				req.headers,
				staging(root),
				excelBytesLimit + 1,
			).catch(() => {
				throw new BadRequestException("报价文件上传失败或超过 20 MiB");
			});
			return this.files.stage(actor, companyId, file);
		});
	}
	@Get(":id/source-document")
	@Header("Cache-Control", "private, no-store")
	source(
		@Session() session: UserSession<typeof auth> | null,
		@Param("id") id: string,
		@Res({ passthrough: true }) res: Response,
	) {
		return this.serve(session, id, "source", res);
	}
	@Get(":id/export")
	@Header("Cache-Control", "private, no-store")
	export(
		@Session() session: UserSession<typeof auth> | null,
		@Param("id") id: string,
		@Query("format") format: string,
		@Res({ passthrough: true }) res: Response,
		@Query("templateId") templateId?: string,
		@Query("transport") transport?: string,
	) {
		if (format !== "template" && format !== "xlsx" && format !== "pdf")
			throw new BadRequestException("导出格式无效");
		return this.serve(session, id, format, res, templateId, transport);
	}
	private async serve(
		session: UserSession<typeof auth> | null,
		id: string,
		format: "source" | "template" | "xlsx" | "pdf",
		res: Response,
		templateId?: string,
		transport?: string,
	) {
		const file = await this.scoped(session, false, () =>
			this.files.download(id, format, templateId),
		);
		res.setHeader("X-Content-Type-Options", "nosniff");
		if (format === "pdf" && templateId && transport === "base64") {
			res.type("application/json");
			return { data: file.bytes.toString("base64") };
		}
		return new StreamableFile(file.bytes, {
			type: file.type,
			disposition:
				"attachment; filename*=UTF-8''" + encodeURIComponent(file.name),
			length: file.bytes.length,
		});
	}
}
