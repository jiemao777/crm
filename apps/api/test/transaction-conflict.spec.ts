import { expect, test } from "bun:test";
import { Prisma } from "@crm/db";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";

test("recognizes only Prisma transaction write conflicts", () => {
	const error = (code: string, meta?: Record<string, unknown>) =>
		new Prisma.PrismaClientKnownRequestError("fixture", {
			code,
			clientVersion: "7.9.1",
			meta,
		});
	expect(isTransactionWriteConflict(error("P2034"))).toBe(true);
	expect(
		isTransactionWriteConflict(
			error("P2010", {
				driverAdapterError: { cause: { kind: "TransactionWriteConflict" } },
			}),
		),
	).toBe(true);
	const direct = (kind: string) =>
		Object.assign(new Error(kind, { cause: { kind } }), {
			name: "DriverAdapterError",
		});
	expect(isTransactionWriteConflict(direct("TransactionWriteConflict"))).toBe(
		true,
	);
	for (const value of [
		direct("TableDoesNotExist"),
		error("P2010"),
		error("P2010", {
			driverAdapterError: { cause: { kind: "TableDoesNotExist" } },
		}),
		error("P2002"),
		error("P2010", { driverAdapterError: null }),
		{ code: "P2034" },
		new Error("serialization failure"),
		null,
	])
		expect(isTransactionWriteConflict(value)).toBe(false);
});
