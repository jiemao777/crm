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
	mailAddressBookRemoveInput,
	mailAddressBookSaveInput,
	mailContactListInput,
} from "./mail-contacts.contracts";
import { MailContactsService } from "./mail-contacts.service";

@Router({ alias: "mailContacts" })
@UseMiddlewares(AuthMiddleware)
export class MailContactsRouter {
	constructor(
		@Inject(MailContactsService) private readonly service: MailContactsService,
	) {}
	@Query({ input: mailContactListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailContactListInput>,
	) {
		return this.service.list(input, ctx.user.id);
	}
	@Query()
	options(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.options(ctx.user.id);
	}
	@Mutation({ input: mailAddressBookSaveInput })
	save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailAddressBookSaveInput>,
	) {
		return this.service.save(input, ctx.user.id);
	}
	@Mutation({ input: mailAddressBookRemoveInput })
	remove(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailAddressBookRemoveInput>,
	) {
		return this.service.remove(input, ctx.user.id);
	}
}
