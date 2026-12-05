import { expect, it } from "bun:test";
import { customerImportInput } from "../src/companies/customer-import.contracts";
import { customerImportHash } from "../src/companies/customer-import-hash";

it("keeps mapping order stable while detecting changed CSV or mapping", () => {
	const input = customerImportInput.parse({
		csv: "Name,Domain\nExample,example.test",
		mapping: [
			{ column: 0, field: "name" },
			{ column: 1, field: "domain" },
		],
	});
	const hash = customerImportHash(input);
	if (input.csv === undefined) throw Error("CSV fixture required");
	expect(
		customerImportHash({ ...input, mapping: [...input.mapping].reverse() }),
	).toBe(hash);
	expect(
		customerImportHash({
			...input,
			csv: input.csv.replace("Example", "Changed"),
		}),
	).not.toBe(hash);
	expect(
		customerImportHash({
			...input,
			mapping: [
				{ column: 0, field: "name" },
				{ column: 1, field: "industry" },
			],
		}),
	).not.toBe(hash);
});

it("binds retries to the approved valid record set regardless of ordering", () => {
	const input = customerImportInput.parse({
		csv: "Name\nOne\nTwo",
		mapping: [{ column: 0, field: "name" }],
	});
	const hash = customerImportHash({
		...input,
		expectedValidRecordNumbers: [2, 3],
	});
	expect(
		customerImportHash({ ...input, expectedValidRecordNumbers: [3, 2] }),
	).toBe(hash);
	expect(
		customerImportHash({ ...input, expectedValidRecordNumbers: [2] }),
	).not.toBe(hash);
});
