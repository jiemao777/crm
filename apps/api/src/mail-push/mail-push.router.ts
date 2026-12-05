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
	type PushSubscriptionInput,
	pushSubscriptionInput,
	pushUnsubscribeInput,
} from "./mail-push.contracts";
import { MailPushService } from "./mail-push.service";

@Router({ alias: "mailPush" })
@UseMiddlewares(AuthMiddleware)
export class MailPushRouter {
	constructor(
		@Inject(MailPushService) private readonly push: MailPushService,
	) {}

	@Query()
	publicKey() {
		return this.push.publicKey();
	}

	@Mutation({ input: pushSubscriptionInput })
	async subscribe(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: PushSubscriptionInput,
	) {
		return this.push.subscribe(
			ctx.user.id,
			input,
			ctx.req?.headers["user-agent"],
		);
	}

	@Mutation({ input: pushUnsubscribeInput })
	async unsubscribe(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof pushUnsubscribeInput>,
	) {
		return this.push.unsubscribe(ctx.user.id, input.endpoint);
	}
}
