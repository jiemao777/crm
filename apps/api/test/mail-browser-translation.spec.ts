import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { AccessService } from "../src/access/access.service";
import { MailExportService } from "../src/google/mail-export.service";

test("browser translation view escapes untrusted mail and includes quoted history", async () => {
	const db = {
		member: { findUnique: async () => ({ role: "owner" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		emailMessage: {
			findFirst: async () => ({
				subject: "Order <script>alert(1)</script>",
				body: "Latest message",
				bodyHtml:
					"<p>Latest message</p><blockquote>Quoted history</blockquote>",
			}),
		},
	} as unknown as Db;
	const result = await new MailExportService(
		db,
		new AccessService(db),
	).browserTranslationView("mail-a", "owner-a");
	expect(result).toContain("Quoted history");
	expect(result).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
	expect(result).not.toContain("<script>");
});

test("browser translation view rejects unauthorized subordinate before reading mail", async () => {
	let reads = 0;
	const db = {
		member: { findUnique: async () => ({ role: "owner" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		emailMessage: {
			findFirst: async () => {
				reads += 1;
				return null;
			},
		},
	} as unknown as Db;
	const access = new AccessService(db);
	access.assertSubordinateMailbox = async () => {
		throw new Error("Denied");
	};
	await expect(
		new MailExportService(db, access).browserTranslationView(
			"mail-a",
			"owner-a",
			"other-a",
		),
	).rejects.toThrow("Denied");
	expect(reads).toBe(0);
});
