import { expect, test } from "bun:test";
import { customerOwnerTransferInput } from "../src/companies/customer-owner-transfer.contracts";

test("ownership transfer keeps sharing explicit and requires an identifiable versioned target batch", () => {
	const input = {
		requestId: "153c0d99-0653-4eae-97f9-2774963c174f",
		mode: "TRANSFER",
		targetUserId: "member",
		companies: [
			{ id: "customer", ownerId: null, updatedAt: "2026-10-09T10:00:00.000Z" },
		],
		sharing: { orders: false, mail: true, calendar: false },
	};
	expect(customerOwnerTransferInput.parse(input).sharing).toEqual(
		input.sharing,
	);
	expect(
		customerOwnerTransferInput.safeParse({ ...input, mode: "REASSIGN" })
			.success,
	).toBe(true);
	for (const changed of [
		{ ...input, requestId: "" },
		{ ...input, targetUserId: " " },
		{ ...input, sharing: { mail: true } },
		{ ...input, sharing: { ...input.sharing, mailbox: true } },
		{ ...input, companies: [] },
		{ ...input, companies: [input.companies[0], input.companies[0]] },
		{ ...input, companies: [{ id: "customer", ownerId: null }] },
		{
			...input,
			companies: [{ ...input.companies[0], updatedAt: "yesterday" }],
		},
		{ ...input, ownerId: "unexpected" },
	])
		expect(customerOwnerTransferInput.safeParse(changed).success).toBe(false);
});
