import type { Db } from "@crm/db";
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
import { requireWorkspaceAdmin } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	accessAssignmentInput,
	accessCreateAccountInput,
	accessDisableInput,
	accessInviteInput,
	accessMailboxInput,
	accessMailImpactInput,
	accessPolicyInput,
	accessPreviewInput,
	accessRecordInput,
	accessRecordShareInput,
	accessRenameAccountInput,
	accessResetPasswordInput,
	accessRoleInput,
	accessRoleVersionInput,
	accessRoleVisibilityInput,
	accessSenderInput,
	accessTeamInput,
	accessUserInput,
} from "./access.contracts";
import { AccessService } from "./access.service";
import { AccessAccountsService } from "./access-accounts.service";
import {
	CustomerFieldAccessService,
	readFieldPolicyInput,
	saveBuiltinFieldInput,
	saveFieldPolicyInput,
} from "./customer-field-access.service";

@Router({ alias: "access" })
@UseMiddlewares(AuthMiddleware)
export class AccessRouter {
	constructor(
		@Inject(AccessService) private readonly access: AccessService,
		@Inject(AccessAccountsService)
		private readonly accounts: AccessAccountsService,
		@InjectDatabase() private readonly db: Db,
		@Inject(CustomerFieldAccessService)
		private readonly fields: CustomerFieldAccessService = new CustomerFieldAccessService(
			db,
		),
	) {}

	@Query() async myFieldPermissions(@Ctx() ctx: AuthedTrpcContext) {
		return this.fields.mine(ctx.user.id);
	}
	@Query() async fieldDisplay(@Ctx() ctx: AuthedTrpcContext) {
		return this.fields.fieldDisplay(ctx.user.id);
	}
	@Mutation({ input: saveBuiltinFieldInput }) async saveBuiltinField(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveBuiltinFieldInput>,
	) {
		return this.fields.saveBuiltin(ctx.user.id, input);
	}
	@Query({ input: readFieldPolicyInput }) async roleFieldPermissions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof readFieldPolicyInput>,
	) {
		return this.fields.read(ctx.user.id, input.roleId);
	}
	@Mutation({ input: saveFieldPolicyInput }) async saveRoleFieldPermissions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveFieldPolicyInput>,
	) {
		return this.fields.save(ctx.user.id, input);
	}

	@Query({ input: accessRecordInput })
	async recordPermissions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessRecordInput>,
	) {
		return this.access.recordPermissions(
			ctx.user.id,
			input.resource,
			input.recordId,
		);
	}

	@Query()
	async me(@Ctx() ctx: AuthedTrpcContext) {
		return this.access.effective(ctx.user.id);
	}

	@Query()
	async overview(@Ctx() ctx: AuthedTrpcContext) {
		return this.access.overview(ctx.user.id);
	}

	@Query({ input: accessUserInput })
	async effective(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessUserInput>,
	) {
		await requireWorkspaceAdmin(this.db, ctx.user.id);
		return this.access.effective(input.userId);
	}

	@Mutation()
	async initialize(@Ctx() ctx: AuthedTrpcContext) {
		return this.access.initialize(ctx.user.id);
	}

	@Mutation({ input: accessRoleInput })
	async saveRole(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessRoleInput>,
	) {
		return this.access.saveRole(ctx.user.id, input);
	}

	@Mutation({ input: accessRoleVisibilityInput })
	async setRoleHidden(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessRoleVisibilityInput>,
	) {
		return this.access.changeRole(ctx.user.id, input);
	}

	@Mutation({ input: accessRoleVersionInput })
	async deleteRole(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessRoleVersionInput>,
	) {
		return this.access.changeRole(ctx.user.id, input);
	}

	@Mutation({ input: accessRenameAccountInput })
	async renameAccount(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessRenameAccountInput>,
	) {
		return this.accounts.rename(ctx.user.id, input);
	}

	@Mutation({ input: accessAssignmentInput })
	async assign(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessAssignmentInput>,
	) {
		return this.access.assign(ctx.user.id, input);
	}

	@Mutation({ input: accessTeamInput })
	async createTeam(@Ctx() ctx: AuthedTrpcContext, @Input("name") name: string) {
		return this.access.createTeam(ctx.user.id, name);
	}

	@Mutation({ input: accessDisableInput })
	async disable(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessDisableInput>,
	) {
		return this.access.disable(ctx.user.id, input.userId, input.disabled);
	}

	@Query({ input: accessPreviewInput })
	async preview(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessPreviewInput>,
	) {
		return this.access.preview(ctx.user.id, input);
	}

	@Query({ input: accessMailImpactInput })
	async mailImpact(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessMailImpactInput>,
	) {
		return this.access.mailImpact(ctx.user.id, input);
	}

	@Mutation({ input: accessPolicyInput })
	async setEnabled(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessPolicyInput>,
	) {
		return this.access.setEnabled(ctx.user.id, input);
	}

	@Mutation({ input: accessCreateAccountInput })
	async createAccount(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessCreateAccountInput>,
	) {
		return this.accounts.create(ctx.user.id, input);
	}

	@Mutation({ input: accessResetPasswordInput })
	async resetPassword(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessResetPasswordInput>,
	) {
		return this.accounts.resetPassword(ctx.user.id, input);
	}

	@Mutation({ input: accessUserInput })
	async deleteAccount(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessUserInput>,
	) {
		return this.accounts.remove(ctx.user.id, input.userId);
	}

	@Query({ input: accessUserInput })
	async ownedCustomers(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessUserInput>,
	) {
		return this.accounts.ownedCustomers(ctx.user.id, input.userId);
	}

	@Mutation({ input: accessInviteInput })
	async invite(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessInviteInput>,
	) {
		return this.access.invite(ctx.user.id, input);
	}

	@Query()
	async mailboxes(@Ctx() ctx: AuthedTrpcContext) {
		return this.access.mailboxes(ctx.user.id);
	}

	@Mutation({ input: accessMailboxInput })
	async saveMailbox(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessMailboxInput>,
	) {
		return this.access.saveMailbox(ctx.user.id, input);
	}

	@Mutation({ input: accessSenderInput })
	async chooseSender(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessSenderInput>,
	) {
		return this.access.chooseSender(ctx.user.id, input);
	}

	@Query()
	async recordShares(@Ctx() ctx: AuthedTrpcContext) {
		return this.access.recordShares(ctx.user.id);
	}

	@Mutation({ input: accessRecordShareInput })
	async shareRecord(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessRecordShareInput>,
	) {
		return this.access.shareRecord(ctx.user.id, input);
	}
}
