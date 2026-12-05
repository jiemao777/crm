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
import {
	customerImportHistoryInput,
	customerImportInput,
	customerImportInspectInput,
	customerImportJobInput,
	customerImportPoolGroupsInput,
	customerImportRemainingApplyInput,
	customerImportRemainingPreviewInput,
	customerImportRunInput,
	customerImportStartInput,
} from "./customer-import.contracts";
import { CustomerImportService } from "./customer-import.service";
import { CustomerImportRunnerService } from "./customer-import-runner.service";

@Router({ alias: "customerImport" })
@UseMiddlewares(AuthMiddleware)
export class CustomerImportRouter {
	constructor(
		@Inject(CustomerImportService)
		private readonly service: CustomerImportService,
		@Inject(CustomerImportRunnerService)
		private readonly runner: CustomerImportRunnerService,
	) {}

	@Query({ input: customerImportPoolGroupsInput })
	poolGroups(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerImportPoolGroupsInput>,
	) {
		return this.service.poolGroups(ctx.user.id, input.target);
	}

	@Mutation({ input: customerImportRemainingApplyInput })
	remainingApply(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof customerImportRemainingApplyInput>,
	) {
		return this.service.remainingApply(ctx.user.id, input);
	}
	@Mutation({ input: customerImportRemainingPreviewInput })
	remainingPreview(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerImportRemainingPreviewInput>,
	) {
		return this.service.remainingPreview(ctx.user.id, input);
	}
	@Mutation({ input: customerImportInspectInput })
	inspect(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerImportInspectInput>,
	) {
		return this.service.inspect(ctx.user.id, input);
	}

	@Mutation({ input: customerImportRunInput })
	run(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerImportRunInput>,
	) {
		return this.runner.run(
			ctx.user.id,
			input.jobId,
			input.duplicateConfirmation,
		);
	}

	@Mutation({ input: customerImportStartInput })
	start(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerImportStartInput>,
	) {
		return this.service.start(ctx.user.id, input);
	}

	@Query({ input: customerImportJobInput })
	job(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerImportJobInput>,
	) {
		return this.service.job(ctx.user.id, input.jobId);
	}

	@Mutation({ input: customerImportJobInput })
	cancel(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerImportJobInput>,
	) {
		return this.service.cancel(ctx.user.id, input.jobId);
	}

	@Query({ input: customerImportJobInput })
	errors(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerImportJobInput>,
	) {
		return this.service.errors(ctx.user.id, input.jobId);
	}

	@Query({ input: customerImportHistoryInput })
	history(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerImportHistoryInput>,
	) {
		return this.service.history(ctx.user.id, input);
	}

	@Mutation({ input: customerImportInput })
	preview(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerImportInput>,
	) {
		return this.service.preview(ctx.user.id, input);
	}
}
