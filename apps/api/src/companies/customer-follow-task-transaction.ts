import { Prisma } from "@crm/db";
import { ConflictException } from "@nestjs/common";

export class CustomerFollowTaskConcurrencyException extends ConflictException {
	constructor() {
		super("跟进任务正在并发更新，请稍后重试");
	}
}

export async function customerFollowTaskTransaction<T>(
	operation: () => Promise<T>,
): Promise<T> {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			return await operation();
		} catch (error) {
			if (
				!(error instanceof Prisma.PrismaClientKnownRequestError) ||
				!["P2002", "P2034"].includes(error.code)
			)
				throw error;
			if (attempt === 2) throw new CustomerFollowTaskConcurrencyException();
		}
	}
	throw new CustomerFollowTaskConcurrencyException();
}
