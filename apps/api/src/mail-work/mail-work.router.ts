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
	MailWorkService,
	pendingChangeInput,
	pendingListInput,
	workChangeInput,
	workIdInput,
	workListInput,
} from "./mail-work.service";
@Router({ alias: "mailWork" })
@UseMiddlewares(AuthMiddleware)
export class MailWorkRouter {
	constructor(
		@Inject(MailWorkService) private readonly work: MailWorkService,
	) {}
	@Query({ input: pendingListInput })
	async pendingList(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pendingListInput>,
	) {
		return this.work.pendingList(input, ctx.user.id);
	}
	@Mutation({ input: pendingChangeInput })
	async changePending(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pendingChangeInput>,
	) {
		return this.work.changePending(input, ctx.user.id);
	}
	@Query({ input: pendingListInput })
	async pendingSelection(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pendingListInput>,
	) {
		return this.work.pendingList(input, ctx.user.id, true);
	}
	@Query({ input: workListInput })
	async list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof workListInput>,
	) {
		return this.work.list(input, ctx.user.id);
	}
	@Query()
	async summary(@Ctx() ctx: AuthedTrpcContext) {
		return this.work.summary(ctx.user.id);
	}
	@Query({ input: workIdInput })
	async detail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("threadId") threadId: string,
	) {
		return this.work.detail(threadId, ctx.user.id);
	}
	@Query({ input: workIdInput })
	async assignees(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("threadId") threadId: string,
	) {
		return this.work.assignees(threadId, ctx.user.id);
	}
	@Query()
	async personalBaseline(@Ctx() ctx: AuthedTrpcContext) {
		return this.work.previewPersonalBaseline(ctx.user.id);
	}
	@Mutation({ input: workChangeInput })
	async change(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof workChangeInput>,
	) {
		return this.work.change(input, ctx.user.id);
	}
}
