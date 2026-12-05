export function withCustomerDuplicateScopeFixture<T extends object>(
	transaction: T,
) {
	const originalQuery =
		"$queryRaw" in transaction && typeof transaction.$queryRaw === "function"
			? transaction.$queryRaw
			: null;
	const originalExecute =
		"$executeRaw" in transaction &&
		typeof transaction.$executeRaw === "function"
			? transaction.$executeRaw
			: null;
	return {
		...transaction,
		$queryRaw: async (
			query: TemplateStringsArray,
			...parameters: unknown[]
		) => {
			if (query.join("").includes('FROM "customerPoolOrganizationSettings"'))
				return [];
			if (originalQuery)
				return Reflect.apply(originalQuery, transaction, [
					query,
					...parameters,
				]);
			throw new Error("Unexpected customer fixture SQL read");
		},
		$executeRaw: async (
			query: TemplateStringsArray,
			...parameters: unknown[]
		) => {
			if (
				query.join("").includes("pg_advisory_xact_lock_shared") &&
				parameters[0] === "customer-pool-organizations"
			)
				return 0;
			if (originalExecute)
				return Reflect.apply(originalExecute, transaction, [
					query,
					...parameters,
				]);
			throw new Error("Unexpected customer fixture SQL write");
		},
	};
}
