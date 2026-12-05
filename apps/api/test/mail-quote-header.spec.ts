import { expect, test } from "bun:test";
import {
	mailDocumentText,
	readMailDocument,
	renderMailDocument,
} from "@crm/db/mail-content";
import { quoteHeader, quoteTime } from "../src/google/mail-compose.service";

test("reply quotes open with the original site's header in the reader's mail time zone", () => {
	expect(quoteTime(new Date("2026-11-21T00:41:00Z"), "Asia/Shanghai")).toBe(
		"2026-11-21 08:41",
	);
	const header = quoteHeader(
		{
			fromName: "WILLIE MACK STANSELL III",
			fromEmail: "buyer@example.test",
			sentAt: new Date("2026-11-21T00:41:00Z"),
			subject: "Re: Inquiry",
		},
		[
			{ email: "eric@example.test", name: null, kind: "to" },
			{ email: "boss@example.test", name: "Boss", kind: "cc" },
		],
		"Asia/Shanghai",
	);
	const document = readMailDocument({
		type: "doc",
		content: [{ type: "blockquote", content: header }],
	});
	const text = mailDocumentText(document);
	expect(text).toContain("------------------ Original ------------------");
	expect(text).toContain(
		"发件人： WILLIE MACK STANSELL III <buyer@example.test>",
	);
	expect(text).toContain("发送时间： 2026-11-21 08:41");
	expect(text).toContain("收件人： eric@example.test");
	expect(text).toContain("抄送： Boss <boss@example.test>");
	expect(text).toContain("主题： Re: Inquiry");
	const html = renderMailDocument(document).html;
	expect(html).toContain("background-color:#EFEFEF");
	expect(html).toContain("border-collapse:collapse;width:100%");
	expect(html).toMatch(/^<blockquote style="margin:0;padding:0;border:0">/);
	expect(html).not.toContain("border:1px solid");
});
