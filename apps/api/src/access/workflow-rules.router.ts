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
import { workflowRulesSaveInput } from "./workflow-rules.contracts";
import { WorkflowRulesService } from "./workflow-rules.service";

@Router({ alias: "workflowRules" })
@UseMiddlewares(AuthMiddleware)
export class WorkflowRulesRouter {
	constructor(
		@Inject(WorkflowRulesService) private readonly rules: WorkflowRulesService,
	) {}

	@Query()
	list(@Ctx() ctx: AuthedTrpcContext) {
		return this.rules.list(ctx.user.id);
	}

	@Mutation({ input: workflowRulesSaveInput })
	save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof workflowRulesSaveInput>,
	) {
		return this.rules.save(ctx.user.id, input);
	}
}
