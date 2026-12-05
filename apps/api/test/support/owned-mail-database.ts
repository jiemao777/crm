import { isOwnedTestDatabase } from "@crm/db/owned-test-database";

export function requireOwnedMailDatabase(
	environment: Readonly<Record<string, string | undefined>> = process.env,
) {
	if (!isOwnedTestDatabase(environment))
		throw new Error("Runner-owned isolated mail database required");
}
