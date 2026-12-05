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
	mailCustomerLinkInput,
	mailCustomerPickerInput,
	mailCustomerSourceInput,
	mailResearchHistoryInput,
	mailResearchSaveInput,
} from "./mail-customer.contracts";
import { MailCustomerService } from "./mail-customer.service";
@Router({ alias: "mailCustomer" })
@UseMiddlewares(AuthMiddleware)
export class MailCustomerRouter {
	constructor(
		@Inject(MailCustomerService) private readonly service: MailCustomerService,
	) {}
	@Query({ input: mailCustomerPickerInput }) picker(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailCustomerPickerInput>,
	) {
		return this.service.picker(input, ctx.user.id);
	}
	@Mutation({ input: mailCustomerLinkInput }) linkCustomer(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailCustomerLinkInput>,
	) {
		return this.service.link(input, ctx.user.id);
	}
	@Query({ input: mailCustomerSourceInput }) researchSource(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailCustomerSourceInput>,
	) {
		return this.service.researchSource(input.threadId, ctx.user.id);
	}
	@Query({ input: mailResearchHistoryInput }) researchHistory(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailResearchHistoryInput>,
	) {
		return this.service.researchHistory(input, ctx.user.id);
	}
	@Mutation({ input: mailResearchSaveInput }) saveResearch(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailResearchSaveInput>,
	) {
		return this.service.saveResearch(input, ctx.user.id);
	}
}
