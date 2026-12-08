import { Prisma } from "./generated/prisma/client";

function driverWriteConflict(driver: unknown): boolean {
	if (typeof driver !== "object" || driver === null || !("cause" in driver))
		return false;
	const cause = driver.cause;
	return (
		typeof cause === "object" &&
		cause !== null &&
		"kind" in cause &&
		cause.kind === "TransactionWriteConflict"
	);
}

export function isTransactionWriteConflict(error: unknown): boolean {
	if (error instanceof Error && error.name === "DriverAdapterError")
		return driverWriteConflict(error);
	if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
	return (
		error.code === "P2034" ||
		(error.code === "P2010" &&
			driverWriteConflict(error.meta?.driverAdapterError))
	);
}
