import {
	pdfCompressInput,
	pdfConvertJobIdInput,
	pdfDecryptInput,
	pdfEncryptInput,
	pdfExportImagesInput,
	pdfToDocxInput,
} from "@crm/db/pdf-tools-phase3-contracts";
import { Inject } from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import type { z } from "zod";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import { PdfToolsPhase3Service } from "./pdf-tools-phase3.service";

@Router({ alias: "pdfToolsConvert" })
@UseMiddlewares(AuthMiddleware)
export class PdfToolsPhase3Router {
	constructor(
		@Inject(PdfToolsPhase3Service)
		private readonly service: PdfToolsPhase3Service,
	) {}

	@Query()
	capabilities() {
		return this.service.capabilities();
	}

	@Mutation({ input: pdfExportImagesInput })
	startExportImages(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfExportImagesInput>,
	) {
		return this.service.startExportImages(ctx.user.id, input);
	}

	@Mutation({ input: pdfCompressInput })
	startCompress(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfCompressInput>,
	) {
		return this.service.startCompress(ctx.user.id, input);
	}

	@Mutation({ input: pdfEncryptInput })
	startEncrypt(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfEncryptInput>,
	) {
		return this.service.startEncrypt(ctx.user.id, input);
	}

	@Mutation({ input: pdfDecryptInput })
	startDecrypt(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfDecryptInput>,
	) {
		return this.service.startDecrypt(ctx.user.id, input);
	}

	@Mutation({ input: pdfToDocxInput })
	startPdfToDocx(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToDocxInput>,
	) {
		return this.service.startPdfToDocx(ctx.user.id, input);
	}

	@Query({ input: pdfConvertJobIdInput })
	jobStatus(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfConvertJobIdInput>,
	) {
		return this.service.jobStatus(ctx.user.id, input.jobId);
	}

	@Query()
	listJobs(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.listJobs(ctx.user.id);
	}

	@Mutation({ input: pdfConvertJobIdInput })
	cancelJob(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfConvertJobIdInput>,
	) {
		return this.service.cancelJob(ctx.user.id, input.jobId);
	}
}
