import {
	pdfToolListInput,
	pdfOcrInput,
	pdfOcrTaskInput,
	pdfToolSignatureInput,
	pdfToolSignatureCreateInput,
	pdfToolPagePlanInput,
	pdfToolSplitInput,
	pdfToolRenameInput,
	pdfToolFileInput,
	pdfToolSendInput,
	pdfToolSaveEditsInput,
} from "@crm/db/pdf-tools-contracts";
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
import { PdfToolsService } from "./pdf-tools.service";
function invalidPlan(): never {
	throw new Error("PAGE_PLAN_INVALID");
}
@Router({ alias: "pdfTools" })
@UseMiddlewares(AuthMiddleware)
export class PdfToolsRouter {
	constructor(
		@Inject(PdfToolsService) private readonly service: PdfToolsService,
	) {}
	@Mutation({ input: pdfOcrInput })
	startOcr(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfOcrInput>,
	) {
		return this.service.startOcr(ctx.user.id, input);
	}
	@Query({ input: pdfToolFileInput })
	ocrStatus(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolFileInput>,
	) {
		return this.service.ocrStatus(ctx.user.id, input.fileId);
	}
	@Mutation({ input: pdfOcrTaskInput })
	cancelOcr(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfOcrTaskInput>,
	) {
		return this.service.cancelOcr(ctx.user.id, input.taskId);
	}
	@Query()
	capabilities() {
		return this.service.capabilities();
	}
	@Query({ input: pdfToolFileInput })
	pageImages(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolFileInput>,
	) {
		return this.service.pageImages(ctx.user.id, input.fileId);
	}
	@Query({ input: pdfToolFileInput })
	formFields(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolFileInput>,
	) {
		return this.service.formFields(ctx.user.id, input.fileId);
	}
	@Query()
	"signatures.list"(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.listSignatures(ctx.user.id);
	}
	@Mutation({ input: pdfToolSignatureCreateInput })
	"signatures.create"(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolSignatureCreateInput>,
	) {
		return this.service.createSignature(ctx.user.id, input);
	}
	@Mutation({ input: pdfToolSignatureInput })
	"signatures.delete"(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolSignatureInput>,
	) {
		return this.service.deleteSignature(ctx.user.id, input.signatureId);
	}
	@Query({ input: pdfToolListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolListInput>,
	) {
		return this.service.list(ctx.user.id, input);
	}
	@Mutation({ input: pdfToolRenameInput })
	rename(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolRenameInput>,
	) {
		return this.service.rename(ctx.user.id, input.fileId, input.name);
	}
	@Mutation({ input: pdfToolFileInput })
	delete(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolFileInput>,
	) {
		return this.service.delete(ctx.user.id, input.fileId);
	}
	@Mutation({ input: pdfToolSendInput })
	sendToToolbox(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolSendInput>,
	) {
		return this.service.sendToToolbox(ctx.user.id, input);
	}
	@Query({ input: pdfToolFileInput })
	getEditSession(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolFileInput>,
	) {
		return this.service.getEditSession(ctx.user.id, input.fileId);
	}
	@Mutation({ input: pdfToolSaveEditsInput })
	saveEdits(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolSaveEditsInput>,
	) {
		return this.service.saveEdits(ctx.user.id, input);
	}
	@Mutation({ input: pdfToolPagePlanInput.catch(invalidPlan) })
	organize(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolPagePlanInput>,
	) {
		return this.service.organize(ctx.user.id, input);
	}
	@Mutation({ input: pdfToolSplitInput.catch(invalidPlan) })
	split(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolSplitInput>,
	) {
		return this.service.split(ctx.user.id, input);
	}
	@Mutation({ input: pdfToolFileInput })
	saveBack(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pdfToolFileInput>,
	) {
		return this.service.saveBack(ctx.user.id, input.fileId);
	}
}
