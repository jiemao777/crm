import { auth } from "@crm/auth";
import {
	BadRequestException,
	Body,
	Controller,
	Get,
	Header,
	HttpCode,
	Param,
	Post,
	Query,
	Req,
	StreamableFile,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import { fromNodeHeaders } from "better-auth/node";
import type { Request } from "express";
import { z } from "zod";
import { SalesOrderDocumentGenerationService } from "./sales-order-document-generation.service";
import {
	salesOrderDocumentGrid,
	salesOrderDocumentGridInput,
} from "./sales-order-document-grid";
import {
	salesOrderDocumentGenerateInput,
	salesOrderDocumentPreviewInput,
} from "./sales-order-document-template.contracts";

@Controller("api/order-documents")
export class SalesOrderDocumentGenerationController {
	constructor(
		private readonly generation: SalesOrderDocumentGenerationService,
	) {}

	private async currentUser(
		request: Request,
		session: UserSession<typeof auth> | null,
	) {
		if (!session?.user.id) throw new UnauthorizedException();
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
		return current.user.id;
	}

	@Get(":companyId/orders/:orderId/preview")
	@Header("Cache-Control", "private, no-store")
	async preview(
		@Param("companyId") companyId: string,
		@Param("orderId") orderId: string,
		@Query("shipmentId") shipmentId: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const parsed = z.string().min(1).max(100).optional().safeParse(shipmentId);
		if (!parsed.success) throw new BadRequestException("出运安排标识无效");
		return this.generation.preview(
			await this.currentUser(request, session),
			companyId,
			orderId,
			parsed.data,
		);
	}

	@Get(":companyId/capabilities")
	@Header("Cache-Control", "private, no-store")
	async capabilities(
		@Param("companyId") companyId: string,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.generation.capabilities(
			await this.currentUser(request, session),
			companyId,
		);
	}

	@Post(":companyId/generate")
	@Header("Cache-Control", "private, no-store")
	async generate(
		@Param("companyId") companyId: string,
		@Body() body: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const userId = await this.currentUser(request, session);
		const parsed = salesOrderDocumentGenerateInput
			.omit({ companyId: true })
			.safeParse(body);
		const input = parsed.success
			? salesOrderDocumentGenerateInput.safeParse({ ...parsed.data, companyId })
			: null;
		if (!input?.success)
			throw new BadRequestException("需要有效的订单、模板版本和归档目录");
		return this.generation.generate(userId, input.data);
	}

	@Post(":companyId/preview-file")
	@HttpCode(200)
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async previewFile(
		@Param("companyId") companyId: string,
		@Body() body: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const userId = await this.currentUser(request, session);
		const parsed = salesOrderDocumentPreviewInput
			.omit({ companyId: true })
			.safeParse(body);
		if (!parsed.success)
			throw new BadRequestException("需要有效的订单和模板版本");
		const result = await this.generation.previewFile(userId, {
			...parsed.data,
			companyId,
		});
		const filename = encodeURIComponent(result.filename).replace(
			/['()*]/g,
			(character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
		);
		return new StreamableFile(result.content, {
			type: result.contentType,
			disposition: `attachment; filename*=UTF-8''${filename}`,
			length: result.content.length,
		});
	}

	@Post(":companyId/preview-grid")
	@HttpCode(200)
	@Header("Cache-Control", "private, no-store")
	async previewGrid(
		@Param("companyId") companyId: string,
		@Body() body: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const userId = await this.currentUser(request, session);
		const parsed = salesOrderDocumentGridInput
			.omit({ companyId: true })
			.safeParse(body);
		if (!parsed.success)
			throw new BadRequestException("需要有效的订单、模板版本和预览范围");
		if (parsed.data.format !== "XLSX")
			throw new BadRequestException("网格预览需要 Excel 格式");
		const { sheet, rowStart, columnStart, rowCount, columnCount, ...source } =
			parsed.data;
		const result = await this.generation.previewFile(
			userId,
			{ ...source, companyId },
			true,
		);
		return {
			filename: result.filename,
			...(await salesOrderDocumentGrid(result.content, {
				sheet,
				rowStart,
				columnStart,
				rowCount,
				columnCount,
			})),
		};
	}
}
