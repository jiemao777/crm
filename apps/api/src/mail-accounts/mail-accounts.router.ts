import { Inject, UnauthorizedException } from "@nestjs/common";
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
	connectMailboxAccountInput,
	deleteMailboxAccountInput,
	mailboxAccountIdInput,
	mailboxAliasIdInput,
	saveMailboxAccountGrantInput,
	saveMailboxAliasInput,
	selectMailboxSenderInput,
	startGoogleMailboxInput,
	updateMailboxAccountInput,
	verifyMailboxAliasInput,
} from "./mail-accounts.contracts";
import { MailAccountsService } from "./mail-accounts.service";
import { MailGoogleOAuthService } from "./mail-google-oauth.service";

@Router({ alias: "mailAccounts" })
@UseMiddlewares(AuthMiddleware)
export class MailAccountsRouter {
	constructor(
		@Inject(MailAccountsService) private readonly accounts: MailAccountsService,
		@Inject(MailGoogleOAuthService)
		private readonly oauth: MailGoogleOAuthService,
	) {}

	@Query()
	googleStatus() {
		return this.oauth.status();
	}

	@Mutation({ input: startGoogleMailboxInput })
	async startGoogle(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof startGoogleMailboxInput>,
	) {
		if (!ctx.session?.session.id) throw new UnauthorizedException();
		return this.oauth.start(ctx.user.id, ctx.session.session.id, input);
	}

	@Query()
	async list(@Ctx() ctx: AuthedTrpcContext) {
		return this.accounts.list(ctx.user.id);
	}

	@Mutation({ input: connectMailboxAccountInput })
	async connect(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof connectMailboxAccountInput>,
	) {
		return this.accounts.connect(ctx.user.id, input);
	}

	@Mutation({ input: updateMailboxAccountInput })
	async update(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof updateMailboxAccountInput>,
	) {
		return this.accounts.update(ctx.user.id, input);
	}

	@Mutation({ input: mailboxAccountIdInput })
	async disconnect(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("accountId") accountId: string,
	) {
		return this.accounts.disconnect(ctx.user.id, accountId);
	}

	@Mutation({ input: deleteMailboxAccountInput })
	async deleteAccount(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof deleteMailboxAccountInput>,
	) {
		return this.accounts.deleteAccount(ctx.user.id, input);
	}

	@Mutation({ input: selectMailboxSenderInput })
	async selectSender(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof selectMailboxSenderInput>,
	) {
		return this.accounts.selectSender(ctx.user.id, input);
	}

	@Query({ input: mailboxAccountIdInput })
	async recipients(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("accountId") accountId: string,
	) {
		return this.accounts.recipients(ctx.user.id, accountId);
	}

	@Query({ input: mailboxAccountIdInput })
	async grants(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("accountId") accountId: string,
	) {
		return this.accounts.grants(ctx.user.id, accountId);
	}

	@Mutation({ input: saveMailboxAccountGrantInput })
	async saveGrant(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveMailboxAccountGrantInput>,
	) {
		return this.accounts.saveGrant(ctx.user.id, input);
	}

	@Mutation({ input: saveMailboxAliasInput })
	async addAlias(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveMailboxAliasInput>,
	) {
		return this.accounts.addAlias(ctx.user.id, input);
	}

	@Mutation({ input: mailboxAliasIdInput })
	async requestAliasVerification(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailboxAliasIdInput>,
	) {
		return this.accounts.requestAliasVerification(ctx.user.id, input);
	}

	@Mutation({ input: verifyMailboxAliasInput })
	async verifyAlias(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof verifyMailboxAliasInput>,
	) {
		return this.accounts.verifyAlias(ctx.user.id, input);
	}

	@Mutation({ input: mailboxAliasIdInput })
	async removeAlias(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailboxAliasIdInput>,
	) {
		return this.accounts.removeAlias(ctx.user.id, input);
	}

	@Mutation()
	async reconcileGoogle(@Ctx() ctx: AuthedTrpcContext) {
		return this.accounts.reconcileGoogle(ctx.user.id);
	}

	@Mutation()
	async syncForeground(@Ctx() ctx: AuthedTrpcContext) {
		return this.accounts.syncForeground(ctx.user.id);
	}

	@Mutation({
		input: mailboxAccountIdInput.extend({
			backfill: z.boolean().default(false),
		}),
	})
	async syncNow(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: { accountId: string; backfill: boolean },
	) {
		return this.accounts.syncNow(ctx.user.id, input.accountId, input.backfill);
	}
}
