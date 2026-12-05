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
	receiptAllocateInput,
	receiptCreateInput,
	receiptDetailInput,
	receiptListInput,
	receiptOptionsInput,
	receiptVoidInput,
	sampleCreditFulfillInput,
	sampleCreditOptionsInput,
	sampleCreditQueueInput,
	sampleCreditRejectInput,
	sampleCreditReverseInput,
	sampleFeeConfigureInput,
	sampleFeeDetailInput,
	sampleReceiptLinkInput,
} from "./receipts.contracts";
import { ReceiptsService } from "./receipts.service";

@Router({ alias: "receipts" })
@UseMiddlewares(AuthMiddleware)
export class ReceiptsRouter {
	constructor(
		@Inject(ReceiptsService) private readonly receipts: ReceiptsService,
	) {}

	@Query({ input: receiptListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof receiptListInput>,
	) {
		return this.receipts.list(ctx.user.id, input);
	}

	@Query({ input: receiptDetailInput })
	detail(@Ctx() ctx: AuthedTrpcContext, @Input("id") id: string) {
		return this.receipts.detail(ctx.user.id, id);
	}

	@Query({ input: receiptOptionsInput })
	options(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof receiptOptionsInput>,
	) {
		return this.receipts.options(ctx.user.id, input);
	}

	@Mutation({ input: receiptCreateInput })
	create(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof receiptCreateInput>,
	) {
		return this.receipts.create(ctx.user.id, input);
	}

	@Mutation({ input: receiptAllocateInput })
	allocate(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof receiptAllocateInput>,
	) {
		return this.receipts.addAllocations(ctx.user.id, input);
	}

	@Mutation({ input: receiptVoidInput })
	void(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof receiptVoidInput>,
	) {
		return this.receipts.void(ctx.user.id, input);
	}

	@Query({ input: sampleFeeDetailInput })
	sampleFeeDetail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleFeeDetailInput>,
	) {
		return this.receipts.sampleFeeDetail(ctx.user.id, input.sampleId);
	}

	@Query({ input: sampleCreditOptionsInput })
	sampleCreditOptions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleCreditOptionsInput>,
	) {
		return this.receipts.sampleCreditOptions(ctx.user.id, input);
	}

	@Mutation({ input: sampleFeeConfigureInput })
	configureSampleFee(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleFeeConfigureInput>,
	) {
		return this.receipts.configureSampleFee(ctx.user.id, input);
	}

	@Mutation({ input: sampleReceiptLinkInput })
	linkSampleReceipt(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleReceiptLinkInput>,
	) {
		return this.receipts.linkSampleReceipt(ctx.user.id, input);
	}

	@Query({ input: sampleCreditQueueInput })
	sampleFeeQueue(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleCreditQueueInput>,
	) {
		return this.receipts.sampleFeeQueue(ctx.user.id, input);
	}

	@Mutation({ input: sampleCreditFulfillInput })
	fulfillSampleFeeCredit(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleCreditFulfillInput>,
	) {
		return this.receipts.fulfillSampleFeeCredit(ctx.user.id, input);
	}

	@Mutation({ input: sampleCreditRejectInput })
	rejectSampleFeeCredit(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleCreditRejectInput>,
	) {
		return this.receipts.rejectSampleFeeCredit(ctx.user.id, input);
	}

	@Mutation({ input: sampleCreditReverseInput })
	reverseSampleFeeCredit(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleCreditReverseInput>,
	) {
		return this.receipts.reverseSampleFeeCredit(ctx.user.id, input);
	}
}
