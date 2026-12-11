import { describe, expect, test } from "bun:test";
import { Prisma } from "@crm/db";
import {
	logisticsSaveInput,
	shipmentSaveInput,
} from "../src/shipments/shipments.contracts";
import {
	remainingShipmentQuantity,
	shipmentActions,
} from "../src/shipments/shipments.logic";
import { approvedShipmentOrder } from "../src/shipments/shipments.scope";

const draft = {
	shipmentDate: "2026-11-21",
	shipmentType: "SEA",
	items: [
		{ salesOrderItemId: "line-1", quantity: "0.0001", volume: "0.000001" },
	],
};

describe("shipment admission and exact reservation", () => {
	test("requires explicit sales approval and excludes cancelled orders", () => {
		expect(approvedShipmentOrder).toEqual({
			approvalState: "APPROVED",
			status: { not: "CANCELLED" },
		});
	});

	test("accepts exact fractional quantities and rejects zero, exponent, or excess precision", () => {
		expect(shipmentSaveInput.safeParse(draft).success).toBe(true);
		for (const quantity of ["0", "0.0000", "-1", "1e-4", "0.00001"]) {
			expect(
				shipmentSaveInput.safeParse({
					...draft,
					items: [{ salesOrderItemId: "line-1", quantity }],
				}).success,
			).toBe(false);
		}
		expect(
			remainingShipmentQuantity(
				new Prisma.Decimal("0.3000"),
				new Prisma.Decimal("0.2000"),
			).toFixed(),
		).toBe("0.1");
		expect(
			remainingShipmentQuantity(
				new Prisma.Decimal("0.3000"),
				new Prisma.Decimal("0.3000"),
			).isZero(),
		).toBe(true);
	});

	test("rejects duplicate sales lines and edits without a version", () => {
		expect(
			shipmentSaveInput.safeParse({
				...draft,
				items: [...draft.items, ...draft.items],
			}).success,
		).toBe(false);
		expect(shipmentSaveInput.safeParse({ ...draft, id: "draft" }).success).toBe(
			false,
		);
		expect(
			shipmentSaveInput.safeParse({ ...draft, id: "draft", version: 1 })
				.success,
		).toBe(true);
	});

	test("rejects an estimated delivery earlier than departure", () => {
		expect(
			shipmentSaveInput.safeParse({
				...draft,
				etd: "2026-11-23",
				eta: "2026-11-22",
			}).success,
		).toBe(false);
	});

	test("exposes no mutation on archived, canceled, or unauthorized shipments", () => {
		expect(
			shipmentActions({ status: "DRAFT", legacySource: "FUMENG" }, true),
		).toEqual([]);
		expect(
			shipmentActions({ status: "CANCELLED", legacySource: null }, true),
		).toEqual([]);
		expect(
			shipmentActions({ status: "DRAFT", legacySource: null }, false),
		).toEqual([]);
		expect(
			shipmentActions({ status: "DRAFT", legacySource: null }, true),
		).toEqual(["edit", "confirm", "cancel"]);
		expect(
			shipmentActions({ status: "CONFIRMED", legacySource: null }, true),
		).toEqual(["ship", "cancel"]);
		expect(
			shipmentActions({ status: "SHIPPED", legacySource: null }, true),
		).toEqual(["deliver"]);
	});
});

test("物流类型保存代码，兼容中文和历史自由文本，创建人由服务端指定", () => {
	const edit = { id: "公司", name: "物流", version: 1 };
	for (const [label, code] of [
		["货运/货代", "freight_forwarder"],
		["快递", "express"],
		["银行", "bank"],
		["检验/认证", "inspection"],
		["保险", "insurance"],
		["其他", "other"],
	]) {
		expect(logisticsSaveInput.parse({ ...edit, kind: label }).kind).toBe(code);
		expect(logisticsSaveInput.parse({ ...edit, kind: code }).kind).toBe(code);
	}
	expect(
		logisticsSaveInput.parse({
			name: "物流",
			address: "深圳市福田区",
			phone: "0755-82914400",
			advantages: "美西海派快船",
		}).kind,
	).toBe("other");
	expect(logisticsSaveInput.safeParse({ name: "物流" }).success).toBe(false);
	for (const kind of [" 港口合作 ", "", null, undefined])
		expect(logisticsSaveInput.parse({ ...edit, kind }).kind).toBe(kind);
	expect(
		logisticsSaveInput.safeParse({ ...edit, createdById: "另一个人" }).success,
	).toBe(false);
});
