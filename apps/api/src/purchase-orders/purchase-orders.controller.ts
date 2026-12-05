import { auth } from "@crm/auth";
import {
	BadRequestException,
	Controller,
	ForbiddenException,
	Get,
	Header,
	Inject,
	Param,
	Req,
	StreamableFile,
	UnauthorizedException,
} from "@nestjs/common";
import { fromNodeHeaders } from "better-auth/node";
import type { Request } from "express";
import { purchaseOrderPdf } from "./purchase-order-pdf";
import { purchaseOrderDetailInput } from "./purchase-orders.contracts";
import { PurchaseOrdersService } from "./purchase-orders.service";

@Controller("api/purchase-orders")
export class PurchaseOrdersController {
	constructor(
		@Inject(PurchaseOrdersService)
		private readonly orders: PurchaseOrdersService,
	) {}

	@Get(":id/pdf")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async pdf(@Param("id") id: string, @Req() request: Request) {
		const session = await auth.api.getSession({
			headers: fromNodeHeaders(request.headers),
			query: { disableCookieCache: true },
		});
		if (!session) throw new UnauthorizedException();
		const parsed = purchaseOrderDetailInput.safeParse({ id });
		if (!parsed.success) throw new BadRequestException("采购订单编号无效");
		const order = await this.orders.detail(session.user.id, parsed.data.id);
		if (!order.actions.includes("export"))
			throw new ForbiddenException("采购单尚未审批通过或没有下载权限");
		const bytes = await purchaseOrderPdf(order);
		const current = await this.orders.detail(session.user.id, parsed.data.id);
		if (
			!current.actions.includes("export") ||
			current.version !== order.version
		)
			throw new ForbiddenException("采购单已变更，请重新下载");
		return new StreamableFile(bytes, {
			type: "application/pdf",
			disposition: `attachment; filename*=UTF-8''${encodeURIComponent(order.poNumber)}.pdf`,
			length: bytes.byteLength,
		});
	}
}
