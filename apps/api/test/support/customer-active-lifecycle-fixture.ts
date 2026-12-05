export function activeCustomerLifecycleFixture(
	companyIds: readonly string[],
	ownerIds: readonly string[] = [],
) {
	const ids = new Set(companyIds);
	return {
		$queryRaw: async (query: TemplateStringsArray, ...values: unknown[]) => {
			const sql = Array.isArray(query)
				? query.join("?")
				: (query as unknown as { sql: string }).sql;
			if (
				sql.includes(
					'SELECT enabled,"activeDuplicateScope",version FROM "customerPoolOrganizationSettings"',
				)
			) {
				if (values[0] !== "workspace")
					throw new Error(
						"Unexpected pool organization scope in history fixture",
					);
				return [];
			}
			if (
				sql.includes(
					'SELECT scenario,rules,"emailMode",version FROM "customerDuplicateSettings"',
				)
			)
				return [];
			if (sql.includes("AS maximum") && sql.includes('FROM "company"'))
				return [{ maximum: "0", overflow: false }];
			if (sql.includes('INSERT INTO "customerNumberSequence"'))
				return [{ value: "1" }];
			if (sql.includes('SELECT c."customerType",c."customerNumber",c.name')) {
				if (!ids.has(String(values[0])))
					throw new Error("Unexpected duplicate subject in history fixture");
				return [
					{
						customerType: "CUSTOMER",
						name: "History customer",
						customerNumber: null,
						shortName: null,
						website: null,
						domain: null,
						fax: null,
						email: null,
						phone: null,
						address: null,
						linkedinUrl: null,
						twitterUrl: null,
						contactEmails: [],
						contactPhones: [],
						contactSocial: [],
					},
				];
			}
			if (
				sql.includes("SELECT field FROM (") &&
				sql.includes("results WHERE matched")
			)
				return [];
			if (sql.includes("to_regclass")) return [{ available: true }];
			if (sql.includes("subjects WHERE id IS NOT NULL")) {
				const id = values[0];
				if (typeof id !== "string" || !ids.has(id))
					throw new Error("Unexpected lifecycle subject in history fixture");
				return [{ id }];
			}
			if (sql.includes("AS recycled"))
				return [{ recycled: !ids.has(String(values[0])) }];
			throw new Error("Unexpected lifecycle query in history fixture");
		},
		$executeRaw: async (query: TemplateStringsArray, ...values: unknown[]) => {
			if (
				query.join("?").includes("pg_advisory_xact_lock_shared") &&
				values[0] === "customer-pool-organizations"
			)
				return 1;
			if (
				query.join("?").includes("pg_advisory_xact_lock_shared") &&
				[
					"customer-duplicate-policy:CUSTOMER",
					"customer-duplicate-policy:LEAD",
				].includes(String(values[0]))
			)
				return 1;
			if (
				query.join("?").includes("pg_advisory_xact_lock(130417351,bucket)") &&
				Array.isArray(values[0]) &&
				values[0].every(
					(value) =>
						typeof value === "string" &&
						value.startsWith("customer-duplicate-value:"),
				)
			)
				return 1;
			if (
				!query.join("?").includes("pg_advisory_xact_lock") ||
				!(
					companyIds.some(
						(id) => values[0] === `customer-task-lifecycle:${id}`,
					) ||
					ownerIds.some((id) => values[0] === `customer-restore-capacity:${id}`)
				)
			)
				throw new Error("Unexpected lifecycle lock in history fixture");
			return 1;
		},
	};
}
