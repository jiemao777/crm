import { Inject } from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import { z } from "zod";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	libraryAssetInput,
	libraryIdInput,
	libraryListInput,
	signatureSaveInput,
	templateDeleteInput,
	templatePreviewInput,
	templateSaveInput,
} from "./mail-library.contracts";
import { MailLibraryService } from "./mail-library.service";
import {
	guideListInput,
	guideRemoveInput,
	guideSaveInput,
	SalesGuideService,
} from "./sales-guide.service";
import { guideConfigInput } from "./sales-guide-config";
import { guideImportInput, guideImportStartInput } from "./sales-guide-import";

const signatureDeleteInput = z.object({
	expectedVersion: z.number().int().min(0),
});
@Router({ alias: "mailLibrary" })
@UseMiddlewares(AuthMiddleware)
export class MailLibraryRouter {
	constructor(
		@Inject(SalesGuideService) private readonly guide: SalesGuideService,
		@Inject(MailLibraryService) private readonly library: MailLibraryService,
	) {}
	@Query({ input: guideListInput })
	async salesGuide(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof guideListInput>,
	) {
		return this.guide.list(ctx.user.id, input);
	}
	@Query()
	async guideConfiguration(@Ctx() ctx: AuthedTrpcContext) {
		return this.guide.configuration(ctx.user.id);
	}
	@Mutation({ input: guideConfigInput })
	async saveGuideConfiguration(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof guideConfigInput>,
	) {
		return this.guide.saveConfiguration(input, ctx.user.id);
	}
	@Query()
	async guideImports(@Ctx() ctx: AuthedTrpcContext) {
		return this.guide.importHistory(ctx.user.id);
	}
	@Mutation({ input: guideImportInput })
	async inspectGuideImport(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof guideImportInput>,
	) {
		return this.guide.inspectImport(input, ctx.user.id);
	}
	@Mutation({ input: guideImportStartInput })
	async startGuideImport(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof guideImportStartInput>,
	) {
		return this.guide.startImport(input, ctx.user.id);
	}
	@Mutation({ input: guideSaveInput })
	async saveGuide(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof guideSaveInput>,
	) {
		return this.guide.save(input, ctx.user.id);
	}
	@Mutation({ input: guideRemoveInput })
	async removeGuide(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof guideRemoveInput>,
	) {
		return this.guide.remove(input, ctx.user.id);
	}
	@Query()
	async settings(@Ctx() ctx: AuthedTrpcContext) {
		return this.library.settings(ctx.user.id);
	}
	@Query()
	async images(@Ctx() ctx: AuthedTrpcContext) {
		return this.library.images(ctx.user.id);
	}
	@Query({ input: libraryListInput })
	async templates(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof libraryListInput>,
	) {
		return this.library.list(input, ctx.user.id);
	}
	@Query({ input: libraryIdInput })
	async template(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof libraryIdInput>,
	) {
		return this.library.template(input.id, ctx.user.id);
	}
	@Mutation({ input: signatureSaveInput })
	async saveSignature(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof signatureSaveInput>,
	) {
		return this.library.saveSignature(input, ctx.user.id);
	}
	@Mutation({ input: signatureDeleteInput })
	async removeSignature(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof signatureDeleteInput>,
	) {
		return this.library.removeSignature(input.expectedVersion, ctx.user.id);
	}
	@Mutation({ input: templateSaveInput })
	async saveTemplate(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof templateSaveInput>,
	) {
		return this.library.saveTemplate(input, ctx.user.id);
	}
	@Mutation({ input: templateDeleteInput })
	async removeTemplate(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof templateDeleteInput>,
	) {
		return this.library.removeTemplate(
			input.id,
			input.expectedVersion,
			ctx.user.id,
		);
	}
	@Mutation({ input: templatePreviewInput })
	async previewTemplate(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof templatePreviewInput>,
	) {
		return this.library.preview(input, ctx.user.id);
	}
	@Mutation({ input: libraryAssetInput })
	async uploadImage(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof libraryAssetInput>,
	) {
		return this.library.uploadAsset(input, ctx.user.id);
	}
	@Mutation({ input: libraryIdInput })
	async removeImage(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof libraryIdInput>,
	) {
		return this.library.removeAsset(input.id, ctx.user.id);
	}
}
