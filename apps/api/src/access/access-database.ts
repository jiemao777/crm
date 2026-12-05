import type { Db } from "@crm/db";
import { scopedDatabase } from "@crm/db/access-database";
import { ForbiddenException } from "@nestjs/common";
import { currentAccess } from "./access-context";

export function accessDatabase(database: Db): Db {
	return scopedDatabase(
		database,
		currentAccess,
		(message) => new ForbiddenException(message),
	);
}
