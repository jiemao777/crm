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
import { MailOwnerTransferService } from "../mail/mail-owner-transfer.service";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import { CustomerOwnerTargetsService } from "./customer-owner-targets.service";
import {
	customerOwnerPrepareInput,
	customerOwnerTargetInput,
	customerOwnerTransferInput,
} from "./customer-owner-transfer.contracts";
import { CustomerOwnerTransferService } from "./customer-owner-transfer.service";

@Router({ alias: "customerOwnership" })
@UseMiddlewares(AuthMiddleware)
export class CustomerOwnershipRouter {
	constructor(
		@Inject(MailOwnerTransferService)
		private readonly mailTransfer: MailOwnerTransferService,
		@Inject(CustomerOwnerTargetsService)
		private readonly targetsService: CustomerOwnerTargetsService,
		@Inject(CustomerOwnerTransferService)
		private readonly transferService: CustomerOwnerTransferService,
	) {}

	@Query({ input: customerOwnerTargetInput })
	targets(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerOwnerTargetInput>,
	) {
		return this.targetsService.list(ctx.user.id, input);
	}

	@Mutation({ input: customerOwnerTransferInput })
	transfer(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerOwnerTransferInput>,
	) {
		return this.mailTransfer.submit(ctx.user.id, input);
	}

	@Query()
	mailCapabilities(@Ctx() ctx: AuthedTrpcContext) {
		return this.mailTransfer.capabilities(ctx.user.id);
	}

	@Query({ input: customerOwnerPrepareInput })
	prepare(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerOwnerPrepareInput>,
	) {
		return this.transferService.prepare(ctx.user.id, input);
	}
}
