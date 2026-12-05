import { AsyncLocalStorage } from "node:async_hooks";
import type { AccessGrant } from "@crm/db/access-policy";
import type {
	EffectiveFields,
	FieldObject,
} from "@crm/db/customer-field-access";

export type AccessContext = {
	fieldAccess?: EffectiveFields;
	fieldObject?: FieldObject;
	userId: string;
	grants: AccessGrant[];
	scopes: Record<string, Record<string, unknown>>;
	writeScopes?: Record<string, Record<string, unknown>>;
	readScopes?: Record<string, Record<string, unknown>>;
	resource?: string;
	action?: string;
	publicPoolDealReads?: boolean;
};

const storage = new AsyncLocalStorage<AccessContext | undefined>();
export function currentAccess() {
	return storage.getStore();
}
export function withAccess<T>(
	context: AccessContext | null,
	operation: () => T,
) {
	return storage.run(context ?? undefined, operation);
}
