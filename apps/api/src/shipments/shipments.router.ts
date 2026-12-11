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
import { LogisticsService } from "./logistics.service";
import {
	logisticsSaveBankInput,
	logisticsRemoveBankInput,
	logisticsBankNumberInput,
	logisticsDeleteInput,
	logisticsDetailInput,
	logisticsListInput,
	logisticsSaveInput,
	shipmentDetailInput,
	shipmentListInput,
	shipmentOptionsInput,
	shipmentSaveInput,
	shipmentTransitionInput,
} from "./shipments.contracts";
import { ShipmentsService } from "./shipments.service";

@Router({ alias: "shipments" })
@UseMiddlewares(AuthMiddleware)
export class ShipmentsRouter {
	constructor(
		@Inject(ShipmentsService) private readonly shipments: ShipmentsService,
		@Inject(LogisticsService) private readonly logistics: LogisticsService,
	) {}

	@Query({ input: shipmentListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof shipmentListInput>,
	) {
		return this.shipments.list(ctx.user.id, input);
	}

	@Query({ input: shipmentDetailInput })
	detail(@Ctx() ctx: AuthedTrpcContext, @Input("id") id: string) {
		return this.shipments.detail(ctx.user.id, id);
	}

	@Query({ input: shipmentOptionsInput })
	options(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof shipmentOptionsInput>,
	) {
		return this.shipments.options(ctx.user.id, input);
	}

	@Mutation({ input: shipmentSaveInput })
	save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof shipmentSaveInput>,
	) {
		return this.shipments.save(ctx.user.id, input);
	}

	@Mutation({ input: shipmentTransitionInput })
	transition(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof shipmentTransitionInput>,
	) {
		return this.shipments.transition(ctx.user.id, input);
	}

	@Query({ input: logisticsListInput })
	logisticsList(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof logisticsListInput>,
	) {
		return this.logistics.list(ctx.user.id, input);
	}

	@Query({ input: logisticsDetailInput })
	logisticsDetail(@Ctx() ctx: AuthedTrpcContext, @Input("id") id: string) {
		return this.logistics.detail(ctx.user.id, id);
	}

	@Mutation({ input: logisticsSaveBankInput })
	logisticsSaveBank(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof logisticsSaveBankInput>,
	) {
		return this.logistics.saveBank(ctx.user.id, input);
	}
	@Mutation({ input: logisticsRemoveBankInput })
	logisticsRemoveBank(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof logisticsRemoveBankInput>,
	) {
		return this.logistics.removeBank(ctx.user.id, input);
	}

	@Query({ input: logisticsBankNumberInput })
	logisticsBankNumber(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof logisticsBankNumberInput>,
	) {
		return this.logistics.bankNumber(
			ctx.user.id,
			input.logisticsCompanyId,
			input.id,
		);
	}

	@Mutation({ input: logisticsSaveInput })
	logisticsSave(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof logisticsSaveInput>,
	) {
		return this.logistics.save(ctx.user.id, input);
	}

	@Mutation({ input: logisticsDeleteInput })
	logisticsDelete(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof logisticsDeleteInput>,
	) {
		return this.logistics.remove(ctx.user.id, input);
	}
}
