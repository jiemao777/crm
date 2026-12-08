import { timingSafeEqual } from "node:crypto";
import {
	Controller,
	Get,
	Post,
	Headers,
	Param,
	ParseIntPipe,
	Req,
	Res,
	Inject,
	UnauthorizedException,
} from "@nestjs/common";
import { AllowAnonymous } from "@thallesp/nestjs-better-auth";
import { pdfOcrResult } from "@crm/db/pdf-tools-contracts";
import type { Request, Response } from "express";
import { PdfToolFailure } from "./pdf-tool-storage";
import { PdfToolsService } from "./pdf-tools.service";

function authorize(value?: string) {
	const secret = process.env.AGENT_BRIDGE_SECRET?.trim();
	const expected = Buffer.from("Bearer " + secret),
		actual = Buffer.from(value ?? "");
	if (
		!secret ||
		actual.length !== expected.length ||
		!timingSafeEqual(actual, expected)
	)
		throw new UnauthorizedException();
}
@Controller("internal/pdf-ocr")
export class PdfOcrController {
	constructor(
		@Inject(PdfToolsService) private readonly tools: PdfToolsService,
	) {}
	@Get(":id/:attempt/file")
	@AllowAnonymous()
	async file(
		@Headers("authorization") token: string,
		@Param("id") id: string,
		@Param("attempt", ParseIntPipe) attempt: number,
		@Res() res: Response,
	) {
		authorize(token);
		const { bytes } = await this.tools.ocrSource(id, attempt);
		res.set("Cache-Control", "no-store").type("application/pdf").send(bytes);
	}
	@Post(":id/:attempt/result")
	@AllowAnonymous()
	async finish(
		@Headers("authorization") token: string,
		@Param("id") id: string,
		@Param("attempt", ParseIntPipe) attempt: number,
		@Req() req: Request,
	) {
		authorize(token);
		const parsed = pdfOcrResult.safeParse(req.body);
		if (!parsed.success) throw new PdfToolFailure("OCR_INVALID_RESULT");
		return this.tools.finishOcr(id, attempt, parsed.data);
	}
}
