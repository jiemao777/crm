import { expect, test } from "bun:test";
import { requireIsolatedTaskDatabase } from "./support/isolated-task-database";

const owned = "crm_main_products_test_0123456789abcdef0123456789abcdef";
const url = (name: string, port = "55441") =>
	`postgresql://user:secret@127.0.0.1:${port}/${name}`;

test("accepts the dedicated task database and a runner-owned database", () => {
	expect(() =>
		requireIsolatedTaskDatabase({
			DATABASE_URL: url("crm_access_control_20261006"),
		}),
	).not.toThrow();
	expect(() =>
		requireIsolatedTaskDatabase({
			DATABASE_URL: url(owned),
			OWNED_TEST_DATABASE: owned,
			AGENT_BACKGROUND_TASKS_ENABLED: "false",
		}),
	).not.toThrow();
});

test("refuses unmarked, mismatched, active or non-isolated databases", () => {
	for (const environment of [
		{ DATABASE_URL: url(owned), AGENT_BACKGROUND_TASKS_ENABLED: "false" },
		{
			DATABASE_URL: url(owned),
			OWNED_TEST_DATABASE: `${owned.slice(0, -1)}0`,
			AGENT_BACKGROUND_TASKS_ENABLED: "false",
		},
		{ DATABASE_URL: url(owned), OWNED_TEST_DATABASE: owned },
		{
			DATABASE_URL: url(owned, "55440"),
			OWNED_TEST_DATABASE: owned,
			AGENT_BACKGROUND_TASKS_ENABLED: "false",
		},
		{
			DATABASE_URL: url("crm_ingcho_preview_isolated_c174cd8e"),
			OWNED_TEST_DATABASE: "crm_ingcho_preview_isolated_c174cd8e",
			AGENT_BACKGROUND_TASKS_ENABLED: "false",
		},
	])
		expect(() => requireIsolatedTaskDatabase(environment)).toThrow(
			"Dedicated isolated task database required",
		);
});
