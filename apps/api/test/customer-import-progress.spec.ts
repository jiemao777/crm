import { expect, it } from "bun:test";
import { customerImportProgress } from "../src/companies/customer-import-progress";

it("distinguishes pending work, partial imports and all-failed imports", () => {
	expect(
		customerImportProgress({ pending: 1, imported: 2, failed: 3 }),
	).toEqual({ pending: 1, imported: 2, failed: 3, total: 6, status: "READY" });
	expect(
		customerImportProgress({ pending: 0, imported: 2, failed: 1 }).status,
	).toBe("PARTIAL");
	expect(
		customerImportProgress({ pending: 0, imported: 0, failed: 1 }).status,
	).toBe("FAILED");
	expect(
		customerImportProgress({ pending: 0, imported: 2, failed: 0 }).status,
	).toBe("COMPLETED");
});
