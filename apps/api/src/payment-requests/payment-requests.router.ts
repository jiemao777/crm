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
import {
	customerDocumentStorageRoot,
	deleteCustomerDocumentStorage,
} from "../companies/customer-document-storage";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	paymentRequestDetailInput,
	paymentRequestDocumentInput,
	paymentRequestListInput,
	paymentRequestOptionsInput,
	paymentRequestSaveInput,
	paymentRequestSubmitInput,
	paymentRequestTransitionInput,
	supplierPaymentInput,
	supplierPaymentVoidInput,
} from "./payment-requests.contracts";
import { PaymentRequestsService } from "./payment-requests.service";

@Router({ alias: "paymentRequests" })
@UseMiddlewares(AuthMiddleware)
export class PaymentRequestsRouter {
	constructor(
		@Inject(PaymentRequestsService)
		private readonly requests: PaymentRequestsService,
	) {}

	@Query({ input: paymentRequestListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof paymentRequestListInput>,
	) {
		return this.requests.list(ctx.user.id, input);
	}

	@Query({ input: paymentRequestDetailInput })
	detail(@Ctx() ctx: AuthedTrpcContext, @Input("id") id: string) {
		return this.requests.detail(ctx.user.id, id);
	}

	@Query({ input: paymentRequestOptionsInput })
	options(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof paymentRequestOptionsInput>,
	) {
		return this.requests.options(ctx.user.id, input);
	}

	@Mutation({ input: paymentRequestSaveInput })
	save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof paymentRequestSaveInput>,
	) {
		return this.requests.save(ctx.user.id, input);
	}

	@Mutation({ input: paymentRequestSubmitInput })
	submit(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof paymentRequestSubmitInput>,
	) {
		return this.requests.submit(ctx.user.id, input);
	}

	@Mutation({ input: paymentRequestTransitionInput })
	transition(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof paymentRequestTransitionInput>,
	) {
		return this.requests.transition(ctx.user.id, input);
	}

	@Mutation({ input: supplierPaymentInput })
	pay(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierPaymentInput>,
	) {
		return this.requests.pay(ctx.user.id, input);
	}

	@Mutation({ input: supplierPaymentVoidInput })
	voidPayment(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof supplierPaymentVoidInput>,
	) {
		return this.requests.voidPayment(ctx.user.id, input);
	}

	@Mutation({ input: paymentRequestDocumentInput })
	async deleteDocument(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof paymentRequestDocumentInput>,
	) {
		const { storageKey } = await this.requests.deleteDocument(
			ctx.user.id,
			input,
		);
		const root = customerDocumentStorageRoot();
		if (root)
			await deleteCustomerDocumentStorage(root, storageKey).catch(() => {});
		return { deleted: true };
	}
}
