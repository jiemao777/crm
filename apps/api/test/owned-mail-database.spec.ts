import { expect, test } from "bun:test";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

test("mail fixture accepts only the exact runner-marked isolated database", () => {
	const keys = [
		"DATABASE_URL",
		"OWNED_TEST_DATABASE",
		"MAIL_AUTO_SYNC_ENABLED",
		"AGENT_BACKGROUND_TASKS_ENABLED",
	] as const;
	const original = keys.map((key) => process.env[key]);
	const name = `crm_main_products_test_${"a".repeat(32)}`;
	try {
		process.env.DATABASE_URL = `postgresql://test:synthetic@127.0.0.1:55441/${name}`;
		process.env.OWNED_TEST_DATABASE = name;
		process.env.MAIL_AUTO_SYNC_ENABLED = "false";
		process.env.AGENT_BACKGROUND_TASKS_ENABLED = "false";
		expect(() => requireOwnedMailDatabase()).not.toThrow();
		for (const change of [
			{
				DATABASE_URL:
					"postgresql://test:synthetic@127.0.0.1:55432/crm_mail_privacy_20261004_01",
			},
			{
				DATABASE_URL: `postgresql://test:synthetic@example.test:55441/${name}`,
			},
			{ OWNED_TEST_DATABASE: "another" },
			{ MAIL_AUTO_SYNC_ENABLED: "true" },
			{ AGENT_BACKGROUND_TASKS_ENABLED: "true" },
		]) {
			const before = keys.map((key) => process.env[key]);
			Object.assign(process.env, change);
			expect(() => requireOwnedMailDatabase()).toThrow("Runner-owned");
			keys.forEach((key, index) => {
				const value = before[index];
				if (value === undefined) delete process.env[key];
				else process.env[key] = value;
			});
		}
	} finally {
		keys.forEach((key, index) => {
			const value = original[index];
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		});
	}
});
