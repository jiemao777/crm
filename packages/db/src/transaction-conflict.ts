import { Prisma } from "./generated/prisma/client";

export function isTransactionWriteConflict(error: unknown): boolean {
	if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
	if (error.code === "P2034") return true;
	if (error.code !== "P2010") return false;
	const driver = error.meta?.driverAdapterError;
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
