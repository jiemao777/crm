import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MailListPages } from "../app/(app)/[slug]/mail/mail-list-selection";
import { LanguageProvider } from "../lib/i18n";

test("mail search pagination uses singular and plural English counts", () => {
	for (const [total, pages, expectedCount, expectedPages] of [
		[0, 1, "0 messages", "1 page"],
		[1, 1, "1 message", "1 page"],
		[2, 2, "2 messages", "2 pages"],
	] as const) {
		const html = renderToStaticMarkup(
			<LanguageProvider initialLanguage="en">
				<MailListPages
					total={total}
					page={1}
					pages={pages}
					loading={false}
					onPage={() => undefined}
				/>
			</LanguageProvider>,
		);
		expect(html).toContain(expectedCount);
		expect(html.replace(/<!-- -->/g, "")).toContain(expectedPages);
	}
});
