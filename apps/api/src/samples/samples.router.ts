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
	createSample,
	editSampleRevision,
	sampleCompany,
	sampleDelivery,
	sampleFeedback,
	sampleKey,
	sampleList,
	sampleShipment,
	sampleVersion,
} from "./samples.contracts";
import { SamplesService } from "./samples.service";

const customerOptions = z.object({
	companyId: z.string().min(1).optional(),
	q: z.string().trim().max(200).optional(),
});

@Router({ alias: "samples" })
@UseMiddlewares(AuthMiddleware)
export class SamplesRouter {
	constructor(
		@Inject(SamplesService) private readonly service: SamplesService,
	) {}

	@Query({ input: sampleList })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleList>,
	) {
		return this.service.list(ctx.user.id, input);
	}

	@Query({ input: sampleKey })
	detail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleKey>,
	) {
		return this.service.detail(ctx.user.id, input.id);
	}

	@Query({ input: sampleCompany })
	confirmed(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleCompany>,
	) {
		return this.service.confirmed(ctx.user.id, input.companyId);
	}

	@Query({ input: customerOptions })
	customerOptions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerOptions>,
	) {
		return this.service.customerOptions(ctx.user.id, input.companyId, input.q);
	}

	@Query({ input: sampleCompany })
	documentOptions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleCompany>,
	) {
		return this.service.documentOptions(ctx.user.id, input.companyId);
	}

	@Mutation({ input: createSample })
	create(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof createSample>,
	) {
		return this.service.create(ctx.user.id, input);
	}

	@Mutation({ input: editSampleRevision })
	updateRevision(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof editSampleRevision>,
	) {
		return this.service.updateRevision(ctx.user.id, input);
	}

	@Mutation({ input: sampleVersion })
	newRevision(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleVersion>,
	) {
		return this.service.newRevision(ctx.user.id, input);
	}

	@Mutation({ input: sampleShipment })
	recordShipment(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleShipment>,
	) {
		return this.service.shipment(ctx.user.id, input);
	}

	@Mutation({ input: sampleDelivery })
	recordDelivery(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleDelivery>,
	) {
		return this.service.delivery(ctx.user.id, input);
	}

	@Mutation({ input: sampleFeedback })
	recordFeedback(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleFeedback>,
	) {
		return this.service.feedback(ctx.user.id, input);
	}

	@Mutation({ input: sampleVersion })
	archive(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof sampleVersion>,
	) {
		return this.service.archive(ctx.user.id, input);
	}
}
