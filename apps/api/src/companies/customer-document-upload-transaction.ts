import { type Db, Prisma } from "@crm/db";
import { HttpException } from "@nestjs/common";

export class CustomerDocumentUploadRejectedException extends HttpException {
	constructor(error: unknown) {
		super(
			error instanceof Error
				? error.message
				: "Document upload transaction rejected",
			error instanceof HttpException ? error.getStatus() : 500,
			{ cause: error },
		);
	}
}

export async function customerDocumentUploadTransaction<T>(
	db: Db,
	operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
	let rejected = false;
	try {
		return await db.$transaction(
			async (tx) => {
				try {
					return await operation(tx);
				} catch (error) {
					rejected = true;
					throw error;
				}
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	} catch (error) {
		if (rejected) throw new CustomerDocumentUploadRejectedException(error);
		throw error;
	}
}
