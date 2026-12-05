export function requireIsolatedTaskDatabase(
	environment: Readonly<Record<string, string | undefined>> = process.env,
) {
	const address = new URL(environment.DATABASE_URL ?? "");
	const name = address.pathname.slice(1);
	const dedicated = name === "crm_access_control_20261006";
	const owned =
		/^crm_main_products_test_[a-f0-9]{32}$/.test(name) &&
		environment.OWNED_TEST_DATABASE === name &&
		environment.AGENT_BACKGROUND_TASKS_ENABLED === "false";
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!(dedicated || owned)
	)
		throw new Error("Dedicated isolated task database required");
}
