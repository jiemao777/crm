import type { CustomerDuplicateRejectedError } from "@crm/db/customer-duplicate-check";
import { ConflictException } from "@nestjs/common";

export class CustomerImportDuplicateConflict extends ConflictException {
	readonly blocked: boolean;
	constructor(
		error: CustomerDuplicateRejectedError,
		readonly rowId: string,
	) {
		super({ message: error.message, duplicate: error.decision });
		this.blocked = error.decision.status === "BLOCKED";
	}
}
