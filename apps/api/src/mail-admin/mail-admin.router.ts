import { Inject } from "@nestjs/common";
import { Ctx, Input, Query, Router, UseMiddlewares } from "nestjs-trpc";
import type { z } from "zod";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	mailBindingListInput,
	mailBindingListOutput,
	mailCustomerCreationListOutput,
} from "./mail-admin.contracts";
import { MailAdminService } from "./mail-admin.service";

@Router({ alias: "mailAdmin" })
@UseMiddlewares(AuthMiddleware)
export class MailAdminRouter {
	constructor(
		@Inject(MailAdminService) private readonly mail: MailAdminService,
	) {}

	@Query({ input: mailBindingListInput, output: mailBindingListOutput })
	bindings(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailBindingListInput>,
	) {
		return this.mail.bindings(ctx.user.id, input.page, input.q);
	}

	@Query({
		input: mailBindingListInput,
		output: mailCustomerCreationListOutput,
	})
	customerCreation(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailBindingListInput>,
	) {
		return this.mail.customerCreation(ctx.user.id, input.page, input.q);
	}
}
