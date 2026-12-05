import { Inject } from "@nestjs/common";
import { Ctx, Input, Query, Router, UseMiddlewares } from "nestjs-trpc";
import { z } from "zod";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	subordinateAccountsInput,
	subordinateFailureInput,
	subordinateFailuresInput,
	subordinateFoldersInput,
	subordinateGroupsInput,
	subordinateThreadInput,
	subordinateThreadsInput,
} from "./mail-subordinates.contracts";
import { MailSubordinatesService } from "./mail-subordinates.service";

@Router({ alias: "mailSubordinates" })
@UseMiddlewares(AuthMiddleware)
export class MailSubordinatesRouter {
	constructor(
		@Inject(MailSubordinatesService)
		private readonly subordinates: MailSubordinatesService,
	) {}

	@Query()
	members(@Ctx() ctx: AuthedTrpcContext) {
		return this.subordinates.members(ctx.user.id);
	}

	@Query({ input: subordinateAccountsInput })
	accounts(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof subordinateAccountsInput>,
	) {
		return this.subordinates.accounts(
			ctx.user.id,
			subordinateAccountsInput.parse(input),
		);
	}

	@Query({ input: subordinateFoldersInput })
	labels(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof subordinateFoldersInput>,
	) {
		return this.subordinates.labels(
			ctx.user.id,
			subordinateFoldersInput.parse(input),
		);
	}

	@Query({ input: subordinateFoldersInput })
	folders(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof subordinateFoldersInput>,
	) {
		return this.subordinates.folders(
			ctx.user.id,
			subordinateFoldersInput.parse(input),
		);
	}

	@Query({ input: subordinateThreadsInput })
	threads(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.input<typeof subordinateThreadsInput>,
	) {
		return this.subordinates.threads(
			ctx.user.id,
			subordinateThreadsInput.parse(raw),
		);
	}

	@Query({ input: subordinateThreadInput })
	thread(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.input<typeof subordinateThreadInput>,
	) {
		const input = subordinateThreadInput.parse(raw);
		return this.subordinates.thread(
			ctx.user.id,
			input.subordinateId,
			input.threadId,
		);
	}

	@Query({ input: subordinateGroupsInput })
	groups(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.input<typeof subordinateGroupsInput>,
	) {
		return this.subordinates.groups(
			ctx.user.id,
			subordinateGroupsInput.parse(raw),
		);
	}

	@Query({ input: subordinateFailuresInput })
	failures(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.input<typeof subordinateFailuresInput>,
	) {
		return this.subordinates.failures(
			ctx.user.id,
			subordinateFailuresInput.parse(raw),
		);
	}

	@Query({ input: subordinateFailureInput })
	failure(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.input<typeof subordinateFailureInput>,
	) {
		const input = subordinateFailureInput.parse(raw);
		return this.subordinates.failure(
			ctx.user.id,
			input.subordinateId,
			input.attemptId,
		);
	}
}
