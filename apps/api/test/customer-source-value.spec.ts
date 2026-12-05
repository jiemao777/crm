import { describe, expect, it } from "bun:test";
import type { CustomerSourceTarget } from "@crm/db";
import { resolveCustomerSourceValue } from "../src/companies/customer-source-value";

function database(
	definition: {
		name: string;
		enabled: boolean;
		targets: CustomerSourceTarget[];
	} | null,
	configured: number,
) {
	const calls: string[] = [];
	return {
		calls,
		customerSource: {
			async findUnique(input: { where: { normalizedName: string } }) {
				calls.push(input.where.normalizedName);
				return definition;
			},
			async count() {
				calls.push("count");
				return configured;
			},
		},
	};
}

describe("customer source compatibility boundaries", () => {
	it("allows deal sources and rejects customer-only sources for deals", async () => {
		const valid = database(
			{ name: "Inbound campaign", enabled: true, targets: ["DEAL"] },
			1,
		);
		expect(
			await resolveCustomerSourceValue(valid, "inbound campaign", "DEAL"),
		).toBe("Inbound campaign");
		const invalid = database(
			{ name: "Customer referral", enabled: true, targets: ["CUSTOMER"] },
			1,
		);
		await expect(
			resolveCustomerSourceValue(invalid, "Customer referral", "DEAL"),
		).rejects.toThrow("不适用");
	});
	it("clears an existing source and preserves unchanged historical values without resolving disabled options", async () => {
		const db = database(null, 1);
		expect(await resolveCustomerSourceValue(db, " ", "LEAD", "Old")).toBeNull();
		expect(await resolveCustomerSourceValue(db, "  Old  ", "LEAD", "Old")).toBe(
			"Old",
		);
		expect(db.calls).toEqual([]);
	});
	it("uses the configured spelling for valid selections", async () => {
		const db = database(
			{ name: "Trade Fair", enabled: true, targets: ["LEAD", "CUSTOMER"] },
			1,
		);
		expect(
			await resolveCustomerSourceValue(db, " trade fair ", "CUSTOMER"),
		).toBe("Trade Fair");
		expect(db.calls).toEqual(["trade fair"]);
	});
	it("rejects disabled selections even when no other definition exists", async () => {
		const db = database({ name: "Old", enabled: false, targets: ["LEAD"] }, 0);
		await expect(resolveCustomerSourceValue(db, "Old", "LEAD")).rejects.toThrow(
			"停用",
		);
	});
	it("rejects a deal-only source for customer records", async () => {
		const db = database(
			{ name: "Campaign", enabled: true, targets: ["DEAL"] },
			1,
		);
		await expect(
			resolveCustomerSourceValue(db, "Campaign", "CUSTOMER"),
		).rejects.toThrow("不适用");
	});
	it("rejects unknown values when the target has configured sources", async () => {
		await expect(
			resolveCustomerSourceValue(database(null, 1), "Unknown", "LEAD"),
		).rejects.toThrow("已配置");
	});
	it("keeps free text only for unconfigured targets", async () => {
		expect(
			await resolveCustomerSourceValue(
				database(null, 0),
				"  Legacy import  ",
				"LEAD",
			),
		).toBe("Legacy import");
	});
});
