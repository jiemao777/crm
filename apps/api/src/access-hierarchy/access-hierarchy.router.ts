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
	applyMailPresetsInput,
	presetPreviewInput,
	removeDepartmentInput,
	saveDepartmentInput,
} from "./access-hierarchy.contracts";
import { AccessHierarchyService } from "./access-hierarchy.service";
import { mailInventoryInput } from "./mail-inventory.contracts";
import { MailInventoryService } from "./mail-inventory.service";

@Router({ alias: "accessHierarchy" })
@UseMiddlewares(AuthMiddleware)
export class AccessHierarchyRouter {
	constructor(
		@Inject(AccessHierarchyService)
		private readonly hierarchy: AccessHierarchyService,
		@Inject(MailInventoryService)
		private readonly mailInventoryService: MailInventoryService,
	) {}
	@Query({ input: mailInventoryInput })
	async mailInventory(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailInventoryInput>,
	) {
		return this.mailInventoryService.inventory(input, ctx.user.id);
	}
	@Query()
	async departments(@Ctx() ctx: AuthedTrpcContext) {
		return this.hierarchy.departments(ctx.user.id);
	}
	@Query()
	async presets(@Ctx() ctx: AuthedTrpcContext) {
		return this.hierarchy.presets(ctx.user.id);
	}
	@Mutation({ input: saveDepartmentInput })
	async saveDepartment(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveDepartmentInput>,
	) {
		return this.hierarchy.saveDepartment(input, ctx.user.id);
	}
	@Mutation({ input: removeDepartmentInput })
	async removeDepartment(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof removeDepartmentInput>,
	) {
		return this.hierarchy.removeDepartment(input, ctx.user.id);
	}
	@Query({ input: presetPreviewInput })
	async preview(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof presetPreviewInput>,
	) {
		return this.hierarchy.preview(input, ctx.user.id);
	}
	@Mutation({ input: applyMailPresetsInput })
	async applyPresets(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof applyMailPresetsInput>,
	) {
		return this.hierarchy.apply(input, ctx.user.id);
	}
}
