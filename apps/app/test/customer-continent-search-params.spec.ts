import { describe, expect, it } from "bun:test";
import { companiesSearchParams } from "../app/(app)/[slug]/companies/companies-search-params";

describe("customer continent URL state", () => {
	it("retains continent, country and page together", async () => {
		const values = await companiesSearchParams.load({
			continent: "ASIA",
			country: "中国",
			page: "3",
		});
		expect(companiesSearchParams.toInput(values)).toMatchObject({
			continent: "ASIA",
			country: "中国",
			page: 3,
		});
	});
	it("defaults missing and unrecognized continent values", async () => {
		for (const state of [{}, { continent: "unknown" }, { continent: "asia" }]) {
			expect((await companiesSearchParams.load(state)).continent).toBe("all");
		}
	});
});
