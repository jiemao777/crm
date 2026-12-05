import type { Prisma } from "@crm/db";
import {
	assertCustomerContactIntakeAllowed,
	CustomerContactIntakeBlockedError,
} from "@crm/db/customer-intake-blacklist";
import { BadRequestException } from "@nestjs/common";

export async function requireContactIntakeAllowed(
	db: Pick<Prisma.TransactionClient, "customerIntakeBlacklist">,
	email: string | null | undefined,
) {
	try {
		await assertCustomerContactIntakeAllowed(db, email);
	} catch (error) {
		if (error instanceof CustomerContactIntakeBlockedError)
			throw new BadRequestException(error.message);
		throw error;
	}
}
