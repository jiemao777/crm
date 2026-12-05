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
import { MailSharingService } from "./mail-sharing.service";

const recipientInput = z.object({ recipientId: z.string().min(1) });

@Router({ alias: "mailSharing" })
@UseMiddlewares(AuthMiddleware)
export class MailSharingRouter {
	constructor(
		@Inject(MailSharingService) private readonly sharing: MailSharingService,
	) {}

	@Query()
	async list(@Ctx() ctx: AuthedTrpcContext) {
		return this.sharing.list(ctx.user.id);
	}

	@Query({ input: z.object({ messageId: z.string().min(1) }) })
	async distributionOptions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("messageId") messageId: string,
	) {
		return this.sharing.distributionOptions(ctx.user.id, messageId);
	}

	@Mutation({
		input: z.object({
			messageId: z.string().min(1),
			markRead: z.boolean().default(false),
			recipients: z
				.array(
					z.object({
						userId: z.string().min(1),
						mailboxId: z.string().min(1).nullable(),
					}),
				)
				.min(1)
				.max(100),
		}),
	})
	async grantMessage(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("messageId") messageId: string,
		@Input("recipients") recipients: {
			userId: string;
			mailboxId: string | null;
		}[],
		@Input("markRead") markRead: boolean,
	) {
		return this.sharing.grantMessage(
			ctx.user.id,
			messageId,
			recipients,
			markRead,
		);
	}

	@Mutation({ input: recipientInput })
	async grant(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("recipientId") recipientId: string,
	) {
		return this.sharing.grant(ctx.user.id, recipientId);
	}

	@Mutation({ input: recipientInput })
	async revoke(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("recipientId") recipientId: string,
	) {
		return this.sharing.revoke(ctx.user.id, recipientId);
	}
}
