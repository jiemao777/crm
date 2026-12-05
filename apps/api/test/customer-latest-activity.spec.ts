import { expect, test } from "bun:test";
import {
	customerActivityPreview,
	newestCustomerActivity,
	ordinaryCustomerActivityKind,
} from "../src/companies/customer-latest-activity";

test("migrated outgoing email uses the source title direction", () => {
	expect(
		ordinaryCustomerActivityKind({
			type: "EMAIL",
			subject: "发送给客户一封邮件",
			meta: { okkiMigration: { sourceType: "邮件" } },
		}),
	).toBe("mail-out");
});

test("migrated incoming email uses the source title direction", () => {
	expect(
		ordinaryCustomerActivityKind({
			type: "EMAIL",
			subject: "收到客户一封邮件",
			meta: { okkiMigration: { sourceType: "邮件" } },
		}),
	).toBe("mail-in");
	expect(
		ordinaryCustomerActivityKind({
			type: "EMAIL",
			subject: "其它标题",
			meta: { okkiMigration: { sourceType: "邮件" } },
		}),
	).toBe("note");
});

test("ordinary email activities retain their existing kind", () => {
	for (const meta of [
		null,
		{ okkiMigration: { sourceType: "跟进" } },
		{ okkiMigration: "邮件" },
	]) {
		expect(
			ordinaryCustomerActivityKind({
				type: "EMAIL",
				subject: "发送给客户一封邮件",
				meta,
			}),
		).toBe("note");
	}
	expect(
		ordinaryCustomerActivityKind({
			type: "NOTE",
			subject: "收到客户一封邮件",
			meta: { okkiMigration: { sourceType: "邮件" } },
		}),
	).toBe("note");
});

test("activity previews strip markup, normalize whitespace and limit Unicode characters", () => {
	expect(
		customerActivityPreview("<p>A &amp; B</p>\n<script>secret()</script>   C"),
	).toBe("A & B C");
	expect(customerActivityPreview("😀".repeat(81))).toBe("😀".repeat(80));
	expect(customerActivityPreview(null)).toBe("");
});

test("latest activity selection compares visible candidate timestamps with deterministic ties", () => {
	const older = {
		kind: "note" as const,
		text: "Older",
		at: "2025-01-01T12:00:00Z",
	};
	const newer = {
		kind: "mail-in" as const,
		text: "Newer",
		at: "2026-01-01T12:00:00Z",
	};
	expect(
		newestCustomerActivity([
			{ key: "a", value: older },
			{ key: "b", value: newer },
		]),
	).toEqual(newer);
	expect(
		newestCustomerActivity([
			{ key: "a", value: older },
			{ key: "b", value: { ...older, text: "Tie" } },
		])?.text,
	).toBe("Tie");
	expect(newestCustomerActivity([])).toBeNull();
});
