import { expect, test } from "bun:test";
import { shanghaiDate } from "./business-date";

test("business dates roll over at midnight in Shanghai", () => {
	expect(shanghaiDate(new Date("2026-12-31T15:59:59.999Z"))).toBe("2026-12-31");
	expect(shanghaiDate(new Date("2026-12-31T16:00:00.000Z"))).toBe("2027-01-01");
});
