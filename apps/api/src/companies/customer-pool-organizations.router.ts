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
	poolOrganizationConfigureInput,
	poolOrganizationDuplicateScopeInput,
	poolOrganizationGroupCreateInput,
	poolOrganizationGroupDeleteInput,
	poolOrganizationGroupSaveInput,
	poolOrganizationOwnershipRebuildInput,
	poolOrganizationOwnershipResolveInput,
	poolOrganizationOwnershipReviewsInput,
} from "./customer-pool-organizations.contracts";
import { CustomerPoolOrganizationsService } from "./customer-pool-organizations.service";

@Router({ alias: "customerPoolOrganizations" })
@UseMiddlewares(AuthMiddleware)
export class CustomerPoolOrganizationsRouter {
	constructor(
		@Inject(CustomerPoolOrganizationsService)
		private readonly service: CustomerPoolOrganizationsService,
	) {}
	@Query()
	settings(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.read(ctx.user.id);
	}
	@Query()
	members(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.members(ctx.user.id);
	}
	@Query()
	ownershipCheck(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.ownershipCheck(ctx.user.id);
	}
	@Query({ input: poolOrganizationOwnershipReviewsInput })
	ownershipReviews(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof poolOrganizationOwnershipReviewsInput>,
	) {
		return this.service.ownershipReviews(ctx.user.id, input);
	}
	@Mutation({ input: poolOrganizationOwnershipResolveInput })
	ownershipResolve(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof poolOrganizationOwnershipResolveInput>,
	) {
		return this.service.ownershipResolve(ctx.user.id, input);
	}
	@Mutation({ input: poolOrganizationOwnershipRebuildInput })
	ownershipRebuild(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof poolOrganizationOwnershipRebuildInput>,
	) {
		return this.service.ownershipRebuild(ctx.user.id, input);
	}
	@Mutation({ input: poolOrganizationOwnershipRebuildInput })
	ownershipCancel(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof poolOrganizationOwnershipRebuildInput>,
	) {
		return this.service.ownershipCancel(ctx.user.id, input);
	}
	@Mutation({ input: poolOrganizationDuplicateScopeInput })
	duplicateScope(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof poolOrganizationDuplicateScopeInput>,
	) {
		return this.service.duplicateScope(ctx.user.id, input);
	}
	@Mutation({ input: poolOrganizationGroupCreateInput })
	create(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof poolOrganizationGroupCreateInput>,
	) {
		return this.service.create(ctx.user.id, input);
	}
	@Mutation({ input: poolOrganizationGroupSaveInput })
	save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof poolOrganizationGroupSaveInput>,
	) {
		return this.service.save(ctx.user.id, input);
	}
	@Mutation({ input: poolOrganizationGroupDeleteInput })
	delete(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof poolOrganizationGroupDeleteInput>,
	) {
		return this.service.delete(ctx.user.id, input);
	}
	@Mutation({ input: poolOrganizationConfigureInput })
	configure(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof poolOrganizationConfigureInput>,
	) {
		return this.service.configure(ctx.user.id, input);
	}
}
