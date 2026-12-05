export function isOwnedTestDatabase(
	environment: Readonly<Record<string, string | undefined>> = process.env,
) {
	const connection = environment.DATABASE_URL;
	if (!connection || !URL.canParse(connection)) return false;
	const url = new URL(connection);
	return (
		["postgres:", "postgresql:"].includes(url.protocol) &&
		url.hostname === "127.0.0.1" &&
		url.port === "55441" &&
		/^\/crm_main_products_test_[a-f0-9]{32}$/.test(url.pathname) &&
		url.pathname.slice(1) === environment.OWNED_TEST_DATABASE &&
		environment.MAIL_AUTO_SYNC_ENABLED === "false" &&
		environment.AGENT_BACKGROUND_TASKS_ENABLED === "false"
	);
}
