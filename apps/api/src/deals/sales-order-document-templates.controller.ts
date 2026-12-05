import { createHash } from "node:crypto";
import { auth } from "@crm/auth";
import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Get,
	Header,
	HttpCode,
	Param,
	Post,
	Req,
	StreamableFile,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import { fromNodeHeaders } from "better-auth/node";
import type { Request } from "express";
import { z } from "zod";
import {
	salesOrderDocumentGrid,
	salesOrderDocumentGridInput,
} from "./sales-order-document-grid";
import { restructureSalesOrderDocumentTemplate } from "./sales-order-document-structure";
import {
	salesOrderDocumentStructureOperations,
	salesOrderDocumentTemplateStructureInput,
} from "./sales-order-document-structure.contracts";
import {
	salesOrderDocumentTemplateDeleteInput,
	salesOrderDocumentTemplateSaveInput,
	salesOrderDocumentTemplateSaveMetadata,
} from "./sales-order-document-template.contracts";
import { salesOrderDocumentTemplateEditInput } from "./sales-order-document-template-edit";
import { receiveSalesOrderDocumentTemplate } from "./sales-order-document-template-upload";
import { SalesOrderDocumentTemplatesService } from "./sales-order-document-templates.service";

@Controller("api/order-document-templates")
export class SalesOrderDocumentTemplatesController {
	constructor(private readonly templates: SalesOrderDocumentTemplatesService) {}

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

	@Get()
	@Header("Cache-Control", "private, no-store")
	async list(
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		return this.templates.list(await this.currentUser(request, session));
	}

	@Post()
	@Header("Cache-Control", "private, no-store")
	async save(
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const userId = await this.currentUser(request, session);
		await this.templates.list(userId);
		const upload = await receiveSalesOrderDocumentTemplate(request);
		const metadata = salesOrderDocumentTemplateSaveMetadata.safeParse(
			upload.metadata,
		);
		const parsed = metadata.success
			? salesOrderDocumentTemplateSaveInput.safeParse({
					...metadata.data,
					filename: upload.filename,
				})
			: null;
		if (!parsed?.success)
			throw new BadRequestException("需要有效的模板名称、版本和字段映射");
		return this.templates.save(userId, parsed.data, upload.content);
	}

	@Post(":templateId/edit-cells")
	@Header("Cache-Control", "private, no-store")
	async editCells(
		@Param("templateId") templateId: string,
		@Body() body: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const userId = await this.currentUser(request, session);
		const parsed = salesOrderDocumentTemplateEditInput
			.omit({ templateId: true })
			.safeParse(body);
		if (!parsed.success)
			throw new BadRequestException("需要有效的模板版本和单元格修改");
		return this.templates.editCells(userId, { ...parsed.data, templateId });
	}

	@Post(":templateId/edit-structure")
	@Header("Cache-Control", "private, no-store")
	async editStructure(
		@Param("templateId") templateId: string,
		@Body() body: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const userId = await this.currentUser(request, session);
		const parsed = salesOrderDocumentTemplateStructureInput
			.omit({ templateId: true })
			.safeParse(body);
		if (!parsed.success)
			throw new BadRequestException("需要有效的模板版本和行列结构修改");
		return this.templates.editStructure(userId, { ...parsed.data, templateId });
	}

	@Post(":templateId/versions/:version/structure-preview")
	@HttpCode(200)
	@Header("Cache-Control", "private, no-store")
	async structurePreview(
		@Param("templateId") templateId: string,
		@Param("version") version: string,
		@Body() body: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const userId = await this.currentUser(request, session);
		const parsedVersion = z.coerce.number().int().positive().safeParse(version);
		const parsed = z
			.object({
				operations: salesOrderDocumentStructureOperations,
				grid: salesOrderDocumentGridInput
					.pick({
						sheet: true,
						rowStart: true,
						columnStart: true,
						rowCount: true,
						columnCount: true,
					})
					.default({
						rowStart: 1,
						columnStart: 1,
						rowCount: 50,
						columnCount: 20,
					}),
			})
			.strict()
			.safeParse(body);
		if (!parsedVersion.success || !parsed.success)
			throw new BadRequestException("需要有效的模板版本、结构修改和预览范围");
		const asset = await this.templates.asset(
			userId,
			templateId,
			parsedVersion.data,
		);
		const transformed = await restructureSalesOrderDocumentTemplate(
			asset.content,
			asset.bindings,
			parsed.data.operations,
		);
		const grid = await salesOrderDocumentGrid(
			transformed.content,
			parsed.data.grid,
		);
		await this.templates.asset(
			await this.currentUser(request, session),
			templateId,
			parsedVersion.data,
		);
		return {
			...grid,
			filename: asset.filename,
			version: asset.version,
			sourceSha256: asset.sha256,
			sha256: createHash("sha256").update(transformed.content).digest("hex"),
			bindings: transformed.bindings,
			removedBindings: transformed.removed,
		};
	}

	@Post(":templateId/versions/:version/grid")
	@HttpCode(200)
	@Header("Cache-Control", "private, no-store")
	async grid(
		@Param("templateId") templateId: string,
		@Param("version") version: string,
		@Body() body: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const userId = await this.currentUser(request, session);
		const parsedVersion = z.coerce.number().int().positive().safeParse(version);
		const parsed = salesOrderDocumentGridInput
			.pick({
				sheet: true,
				rowStart: true,
				columnStart: true,
				rowCount: true,
				columnCount: true,
			})
			.safeParse(body);
		if (!parsedVersion.success || !parsed.success)
			throw new BadRequestException("需要有效的模板版本和预览范围");
		const asset = await this.templates.asset(
			userId,
			templateId,
			parsedVersion.data,
		);
		const grid = await salesOrderDocumentGrid(asset.content, parsed.data);
		await this.templates.asset(
			await this.currentUser(request, session),
			templateId,
			parsedVersion.data,
		);
		return {
			...grid,
			filename: asset.filename,
			sha256: asset.sha256,
			version: asset.version,
		};
	}

	@Get(":templateId/versions/:version")
	@Header("Cache-Control", "private, no-store")
	async download(
		@Param("templateId") templateId: string,
		@Param("version") version: string,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const userId = await this.currentUser(request, session);
		const parsed = z.coerce.number().int().positive().safeParse(version);
		if (!parsed.success) throw new BadRequestException("模板版本无效");
		const asset = await this.templates.asset(userId, templateId, parsed.data);
		const filename = encodeURIComponent(asset.filename).replace(
			/['()*]/g,
			(character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
		);
		return new StreamableFile(asset.content, {
			type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
			disposition: `attachment; filename*=UTF-8''${filename}`,
			length: asset.content.length,
		});
	}

	@Delete(":templateId")
	@Header("Cache-Control", "private, no-store")
	async remove(
		@Param("templateId") templateId: string,
		@Body() body: unknown,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const userId = await this.currentUser(request, session);
		const parsed = salesOrderDocumentTemplateDeleteInput
			.omit({ templateId: true })
			.safeParse(body);
		if (!parsed.success) throw new BadRequestException("需要有效的模板版本");
		return this.templates.remove(userId, { ...parsed.data, templateId });
	}

	@Get(":templateId/versions/:version/metadata")
	@Header("Cache-Control", "private, no-store")
	async metadata(
		@Param("templateId") templateId: string,
		@Param("version") version: string,
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		const userId = await this.currentUser(request, session);
		const parsed = z.coerce.number().int().positive().safeParse(version);
		if (!parsed.success) throw new BadRequestException("模板版本无效");
		const asset = await this.templates.asset(userId, templateId, parsed.data);
		return {
			filename: asset.filename,
			bindings: asset.bindings,
			sha256: asset.sha256,
			version: asset.version,
		};
	}
}
