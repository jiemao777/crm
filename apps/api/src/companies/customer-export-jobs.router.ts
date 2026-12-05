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
	customerExportFilteredPreviewInput,
	customerExportFilteredStartInput,
	customerExportJobHistoryInput,
	customerExportJobIdInput,
	customerExportJobStartInput,
} from "./customer-export-jobs.contracts";
import { CustomerExportJobsService } from "./customer-export-jobs.service";

@Router({ alias: "customerExportJobs" })
@UseMiddlewares(AuthMiddleware)
export class CustomerExportJobsRouter {
	constructor(
		@Inject(CustomerExportJobsService)
		private readonly service: CustomerExportJobsService,
	) {}

	@Query()
	capabilities(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.capabilities(ctx.user.id);
	}

	@Query({ input: customerExportFilteredPreviewInput })
	previewFiltered(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerExportFilteredPreviewInput>,
	) {
		return this.service.previewFiltered(ctx.user.id, input);
	}

	@Mutation({ input: customerExportFilteredStartInput })
	startFiltered(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerExportFilteredStartInput>,
	) {
		return this.service.startFiltered(ctx.user.id, input);
	}

	@Mutation({ input: customerExportJobStartInput })
	start(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerExportJobStartInput>,
	) {
		return this.service.start(ctx.user.id, input);
	}

	@Query({ input: customerExportJobHistoryInput })
	history(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerExportJobHistoryInput>,
	) {
		return this.service.history(ctx.user.id, input);
	}

	@Query({ input: customerExportJobIdInput })
	job(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerExportJobIdInput>,
	) {
		return this.service.job(ctx.user.id, input);
	}

	@Mutation({ input: customerExportJobIdInput })
	cancel(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerExportJobIdInput>,
	) {
		return this.service.cancel(ctx.user.id, input);
	}
}
