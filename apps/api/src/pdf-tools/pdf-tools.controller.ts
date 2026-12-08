import type { NestExpressApplication } from "@nestjs/platform-express";
import type { auth } from "@crm/auth";
import {
	Controller,
	Get,
	Post,
	Req,
	Res,
	Param,
	Query,
	Inject,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import { json, type Request, type Response } from "express";
import { receiveCustomerDocumentUpload } from "../companies/customer-document-upload";
import { setMailFileHeaders } from "../mail/send-mail-file";
import {
	PDF_TOOL_MAX_BYTES,
	externalFailure,
	requirePdfStorage,
} from "./pdf-tool-storage";
import { PdfToolsService } from "./pdf-tools.service";
@Controller("api/pdf-tools")
export class PdfToolsController {
	constructor(
		@Inject(PdfToolsService) private readonly tools: PdfToolsService,
	) {}
	@Post("upload")
	async upload(
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		if (!session?.user.id) throw new UnauthorizedException();
		const root = requirePdfStorage();
		const file = await receiveCustomerDocumentUpload(
			request,
			request.headers,
			root,
			PDF_TOOL_MAX_BYTES + 1,
		).catch((error) => {
			throw externalFailure(
				error,
				error instanceof Error && error.message.includes("exceeds")
					? "PDF_TOO_LARGE"
					: "NOT_A_PDF",
			);
		});
		return this.tools.upload(session.user.id, file).catch((error) => {
			throw externalFailure(error, "PDF_TOOL_DISABLED");
		});
	}
	@Get("editor-font")
	async editorFont(
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
		@Query("face") face?: string,
		@Query("weight") weight?: string,
	) {
		if (!session?.user.id) throw new UnauthorizedException();
		response.setHeader("Cache-Control", "private, max-age=3600");
		response
			.type("font/ttf")
			.send(
				await this.tools.editorFont(session.user.id, face, weight === "700"),
			);
	}
	@Get("signatures/:signatureId")
	async signature(
		@Param("signatureId") id: string,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		if (!session?.user.id) throw new UnauthorizedException();
		const { bytes, name } = await this.tools.signaturePng(session.user.id, id);
		setMailFileHeaders(
			{ filename: name, mimeType: "image/png", size: bytes.length },
			response,
			true,
		);
		response.send(bytes);
	}
	@Get("seals/:sealId")
	async seal(
		@Param("sealId") id: string,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		if (!session?.user.id) throw new UnauthorizedException();
		const { bytes, name } = await this.tools.seals.read(session.user.id, id);
		setMailFileHeaders(
			{ filename: name, mimeType: "image/png", size: bytes.length },
			response,
			true,
		);
		response.send(bytes);
	}
	@Get("files/:fileId/font")
	async originalFont(
		@Param("fileId") fileId: string,
		@Query("page") page: string,
		@Query("key") key: string,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		if (!session?.user.id) throw new UnauthorizedException();
		response.setHeader("Cache-Control", "private, no-store");
		response.json(
			await this.tools.originalFont(session.user.id, fileId, Number(page), key),
		);
	}
	@Get("files/:fileId")
	async download(
		@Param("fileId") fileId: string,
		@Query("preview") preview: unknown,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		if (!session?.user.id) throw new UnauthorizedException();
		const { bytes, name } = await this.tools
			.download(session.user.id, fileId)
			.catch((error) => {
				throw externalFailure(error, "PDF_TOOL_DISABLED");
			});
		setMailFileHeaders(
			{ filename: name, mimeType: "application/pdf", size: bytes.length },
			response,
			preview === "1",
		);
		response.send(bytes);
	}
}

export function configurePdfEditBodyParser(app: NestExpressApplication) {
	app.use(/^\/internal\/pdf-ocr\/[^/]+\/\d+\/result$/, json({ limit: "8mb" }));
	app.use(
		/^\/api\/trpc\/(?:[^/,]+,)*pdfTools\.(?:saveEdits|organize|(?:signatures|seals)\.create)(?:,[^/,]+)*$/,
		json({ limit: "18mb" }),
	);
}
