import { Inject } from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	mailImportAction,
	mailImportEntriesInput,
	mailImportId,
	mailImportListPageInput,
} from "./mail-import.contracts";
import { MailImportService } from "./mail-import.service";

@Router({ alias: "mailImport" })
@UseMiddlewares(AuthMiddleware)
export class MailImportRouter {
	constructor(
		@Inject(MailImportService) private readonly imports: MailImportService,
	) {}
	@Query()
	list(@Ctx() context: AuthedTrpcContext) {
		return this.imports.list(context.user.id);
	}
	@Query({ input: mailImportListPageInput })
	listPage(
		@Input() input: { cursor?: string; limit: number },
		@Ctx() context: AuthedTrpcContext,
	) {
		return this.imports.listPage(context.user.id, input);
	}
	@Query({ input: mailImportId })
	get(@Input() input: { id: string }, @Ctx() context: AuthedTrpcContext) {
		return this.imports.get(context.user.id, input.id);
	}
	@Query({ input: mailImportEntriesInput })
	entries(
		@Input() input: { id: string; cursor?: number; limit: number },
		@Ctx() context: AuthedTrpcContext,
	) {
		return this.imports.entries(context.user.id, input);
	}
	@Mutation({ input: mailImportAction })
	cancel(
		@Input() input: { id: string; version: number },
		@Ctx() context: AuthedTrpcContext,
	) {
		return this.imports.cancel(context.user.id, input.id, input.version);
	}
	@Mutation({ input: mailImportAction })
	retry(
		@Input() input: { id: string; version: number },
		@Ctx() context: AuthedTrpcContext,
	) {
		return this.imports.retry(context.user.id, input.id, input.version);
	}
}
