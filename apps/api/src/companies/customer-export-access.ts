import type { Db, Prisma } from "@crm/db";
import { AccessService } from "../access/access.service";
import { CustomerFieldAccessService } from "../access/customer-field-access.service";

export async function customerExportSelection(
	db: Db,
	userId: string,
	ids: string[],
	columns: readonly string[] | undefined,
): Promise<Prisma.CompanyWhereInput> {
	const access = new AccessService(db);
	await access.assert(userId, "company", "read");
	await access.assert(userId, "company", "export");
	const readable = await access.scope(userId, "company", "read");
	const exportable = await access.scope(userId, "company", "export");
	await new CustomerFieldAccessService(db).assertExport(userId, ids, columns);
	return { AND: [{ id: { in: ids } }, readable, exportable] };
}

export async function contactExportSelection(
	db: Db,
	userId: string,
	ids: string[],
): Promise<Prisma.ContactWhereInput> {
	const access = new AccessService(db);
	await access.assert(userId, "contact", "read");
	await access.assert(userId, "contact", "export");
	return {
		AND: [
			{ id: { in: ids } },
			await access.scope(userId, "contact", "read"),
			await access.scope(userId, "contact", "export"),
		],
	};
}
