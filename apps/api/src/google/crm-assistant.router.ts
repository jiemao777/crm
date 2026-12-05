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
	assistantContextInput,
	assistantDraftInput,
	assistantPolishInput,
	CrmAssistantService,
} from "./crm-assistant.service";
import {
	assistantSetupApplyInput,
	assistantSetupInput,
	CrmAssistantSetupService,
} from "./crm-assistant-setup.service";

@Router({ alias: "crmAssistant" })
@UseMiddlewares(AuthMiddleware)
export class CrmAssistantRouter {
	constructor(
		@Inject(CrmAssistantService)
		private readonly assistant: CrmAssistantService,
		@Inject(CrmAssistantSetupService)
		private readonly setup: CrmAssistantSetupService,
	) {}

	@Query({ input: assistantContextInput })
	context(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof assistantContextInput>,
	) {
		return this.assistant.context(input, ctx.user.id);
	}

	@Mutation({ input: assistantDraftInput })
	draft(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof assistantDraftInput>,
	) {
		return this.assistant.draft(input, ctx.user.id);
	}

	@Mutation({ input: assistantPolishInput })
	polish(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof assistantPolishInput>,
	) {
		return this.assistant.polish(input, ctx.user.id);
	}

	@Mutation({ input: assistantSetupInput })
	suggestSetup(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof assistantSetupInput>,
	) {
		return this.setup.suggest(input, ctx.user.id);
	}

	@Mutation({ input: assistantSetupApplyInput })
	applySetup(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof assistantSetupApplyInput>,
	) {
		return this.setup.apply(input, ctx.user.id);
	}

	@Query()
	usage(@Ctx() ctx: AuthedTrpcContext) {
		return this.assistant.usage(ctx.user.id);
	}
}
