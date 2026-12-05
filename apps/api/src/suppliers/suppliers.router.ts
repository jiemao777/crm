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
	supplierAccountNumberInput,
	supplierBankInput,
	supplierChildDeleteInput,
	supplierComparisonInput,
	supplierContactInput,
	supplierDeleteInput,
	supplierDetailInput,
	supplierListInput,
	supplierQuoteInput,
	supplierQuoteListInput,
	supplierSaveInput,
} from "./suppliers.contracts";
import { SuppliersService } from "./suppliers.service";

@Router({ alias: "suppliers" })
@UseMiddlewares(AuthMiddleware)
export class SuppliersRouter {
	constructor(
		@Inject(SuppliersService) private readonly suppliers: SuppliersService,
	) {}

	@Query({ input: supplierListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierListInput>,
	) {
		return this.suppliers.list(ctx.user.id, input);
	}

	@Query({ input: supplierListInput })
	export(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierListInput>,
	) {
		return this.suppliers.export(ctx.user.id, input);
	}

	@Query({ input: supplierDetailInput })
	detail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierDetailInput>,
	) {
		return this.suppliers.detail(ctx.user.id, input.id);
	}

	@Mutation({ input: supplierSaveInput })
	save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierSaveInput>,
	) {
		return this.suppliers.save(ctx.user.id, input);
	}

	@Mutation({ input: supplierDeleteInput })
	remove(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierDeleteInput>,
	) {
		return this.suppliers.remove(ctx.user.id, input);
	}

	@Mutation({ input: supplierContactInput })
	saveContact(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierContactInput>,
	) {
		return this.suppliers.saveContact(ctx.user.id, input);
	}

	@Mutation({ input: supplierChildDeleteInput })
	removeContact(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierChildDeleteInput>,
	) {
		return this.suppliers.removeContact(ctx.user.id, input);
	}

	@Mutation({ input: supplierBankInput })
	saveBank(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierBankInput>,
	) {
		return this.suppliers.saveBank(ctx.user.id, input);
	}

	@Mutation({ input: supplierChildDeleteInput })
	removeBank(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierChildDeleteInput>,
	) {
		return this.suppliers.removeBank(ctx.user.id, input);
	}

	@Query({ input: supplierAccountNumberInput })
	bankNumber(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierAccountNumberInput>,
	) {
		return this.suppliers.bankNumber(ctx.user.id, input.supplierId, input.id);
	}

	@Mutation({ input: supplierQuoteInput })
	addQuote(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierQuoteInput>,
	) {
		return this.suppliers.addQuote(ctx.user.id, input);
	}

	@Query({ input: supplierQuoteListInput })
	quoteHistory(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierQuoteListInput>,
	) {
		return this.suppliers.quoteHistory(ctx.user.id, input);
	}

	@Query({ input: supplierComparisonInput })
	comparisons(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierComparisonInput>,
	) {
		return this.suppliers.comparisons(ctx.user.id, input.productId);
	}
}
