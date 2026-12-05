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
	deleteMailOrganizationInput,
	organizationSearchInput,
	organizeMailInput,
	reportMailSpamInput,
	saveMailBlacklistInput,
	saveMailFolderInput,
	saveMailLabelInput,
	saveMailRuleInput,
} from "./mail-organization.contracts";
import { MailOrganizationService } from "./mail-organization.service";

@Router({ alias: "mailOrganization" })
@UseMiddlewares(AuthMiddleware)
export class MailOrganizationRouter {
	constructor(
		@Inject(MailOrganizationService)
		private readonly organization: MailOrganizationService,
	) {}
	@Query()
	async list(@Ctx() ctx: AuthedTrpcContext) {
		return this.organization.list(ctx.user.id);
	}
	@Query({ input: organizationSearchInput })
	async search(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof organizationSearchInput>,
	) {
		return this.organization.search(ctx.user.id, input);
	}
	@Mutation({ input: saveMailFolderInput })
	async saveFolder(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveMailFolderInput>,
	) {
		return this.organization.saveFolder(ctx.user.id, input);
	}
	@Mutation({ input: saveMailLabelInput })
	async saveLabel(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveMailLabelInput>,
	) {
		return this.organization.saveLabel(ctx.user.id, input);
	}
	@Mutation({ input: saveMailRuleInput })
	async saveRule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveMailRuleInput>,
	) {
		return this.organization.saveRule(ctx.user.id, input);
	}
	@Mutation({ input: saveMailBlacklistInput })
	async saveBlacklist(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveMailBlacklistInput>,
	) {
		return this.organization.saveBlacklist(ctx.user.id, input);
	}
	@Mutation({ input: deleteMailOrganizationInput })
	async remove(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof deleteMailOrganizationInput>,
	) {
		return this.organization.remove(ctx.user.id, input);
	}
	@Mutation({ input: organizeMailInput })
	async organize(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof organizeMailInput>,
	) {
		return this.organization.organize(ctx.user.id, input);
	}
	@Mutation({ input: reportMailSpamInput })
	async reportSpam(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof reportMailSpamInput>,
	) {
		return this.organization.reportSpam(ctx.user.id, input);
	}
}
