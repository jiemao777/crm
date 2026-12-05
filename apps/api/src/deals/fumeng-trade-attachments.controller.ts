import { pipeline } from "node:stream/promises";
import { auth } from "@crm/auth";
import type { Db } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	ConflictException,
	Controller,
	Get,
	Header,
	NotFoundException,
	Param,
	Req,
	Res,
	ServiceUnavailableException,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import { fromNodeHeaders } from "better-auth/node";
import type { Request, Response } from "express";
import { AccessService } from "../access/access.service";
import { withVerifiedCustomerDocumentDownload } from "../companies/customer-document-download";
import { customerDocumentStorageRoot } from "../companies/customer-document-storage";
import { InjectDatabase } from "../database/database.constants";
import { setMailFileHeaders } from "../mail/send-mail-file";
import { historicalSalesOrderScope } from "./sales-order-scope";

@Controller("api/fumeng-trade-attachments/:parent/:parentId")
export class FumengTradeAttachmentsController {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async scope(
		session: UserSession<typeof auth> | null,
		request: Request,
		parent: string,
		parentId: string,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const current = await auth.api.getSession({
			headers: fromNodeHeaders(request.headers),
			query: { disableCookieCache: true },
		});
		if (
			current?.session.id !== session.session.id ||
			current.user.id !== session.user.id
		)
			throw new UnauthorizedException();
		if (parent === "orders") {
			const rule = await historicalSalesOrderScope(this.db, session.user.id);
			if (
				await this.db.salesOrder.findFirst({
					where: { ...rule, id: parentId },
					select: { id: true },
				})
			)
				return { salesOrderId: parentId };
		}
		if (parent === "logistics") {
			const access = await AccessService.effective(this.db, session.user.id);
			if (
				grantScopes(access.grants, "logistics", "read").includes("all") &&
				(await this.db.logisticsCompany.findFirst({
					where: { id: parentId, legacySource: "FUMENG" },
					select: { id: true },
				}))
			)
				return { logisticsCompanyId: parentId };
		}
		throw new NotFoundException("未找到历史单据附件");
	}

	@Get()
	@Header("Cache-Control", "private, no-store")
	async list(
		@Param("parent") parent: string,
		@Param("parentId") parentId: string,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const where = await this.scope(session, request, parent, parentId);
		const records = await this.db.fumengTradeAttachment.findMany({
			where,
			select: { id: true, name: true, byteSize: true, contentType: true },
			orderBy: [{ createdAt: "desc" }, { id: "asc" }],
		});
		return records.map((record) => ({
			...record,
			byteSize: Number(record.byteSize),
		}));
	}

	@Get(":id")
	@Header("Cache-Control", "private, no-store")
	async download(
		@Param("parent") parent: string,
		@Param("parentId") parentId: string,
		@Param("id") id: string,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		const scope = await this.scope(session, request, parent, parentId);
		const record = await this.db.fumengTradeAttachment.findFirst({
			where: { ...scope, id },
		});
		if (!record) throw new NotFoundException("未找到历史单据附件");
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("客户文档存储尚未配置");
		const cancellation = new AbortController();
		const disconnected = () => {
			if (!response.writableFinished) cancellation.abort();
		};
		response.once("close", disconnected);
		try {
			await withVerifiedCustomerDocumentDownload(
				root,
				record.storageKey,
				record,
				async (stream, size) => {
					setMailFileHeaders(
						{ filename: record.name, mimeType: record.contentType, size },
						response,
						false,
					);
					await pipeline(stream, response);
				},
				cancellation.signal,
			);
		} catch (error) {
			if (cancellation.signal.aborted || response.headersSent) return;
			throw new ConflictException("历史附件无法通过完整性验证", {
				cause: error,
			});
		} finally {
			response.removeListener("close", disconnected);
		}
	}
}
