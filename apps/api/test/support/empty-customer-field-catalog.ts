import type { Prisma } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";

export async function useEmptyCustomerFieldCatalog(
	db: Pick<Prisma.TransactionClient, "customerFieldDefinition">,
) {
	const where = {
		createdById: "system",
		id: { in: ["customer-entry-date", "customer-product-range"] },
	};
	if (!isOwnedTestDatabase()) {
		if (await db.customerFieldDefinition.count({ where }))
			throw new Error(
				"The empty field catalog fixture requires a runner-owned database",
			);
		return;
	}
	await db.customerFieldDefinition.deleteMany({ where });
}
