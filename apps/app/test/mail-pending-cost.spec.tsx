import { expect, spyOn, test } from "bun:test";
import * as pending from "@crm/db/mail-pending";
import { renderToStaticMarkup } from "react-dom/server";
import { MailPendingMenu } from "../app/(app)/[slug]/mail/mail-pending-menu";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

test("closed pending menus defer date presets until the user opens one", () => {
	const rows = Array.from({ length: 50 }, (_, i) => ({
		threadId: String(i),
		version: null,
	}));
	const presets = spyOn(pending, "mailPendingPresets");
	try {
		const html = renderToStaticMarkup(
			<TRPCReactProvider>
				<LanguageProvider initialLanguage="zh">
					{rows.map((row) => (
						<MailPendingMenu
							key={row.threadId}
							threadId={row.threadId}
							timeZone="Asia/Shanghai"
							items={[row]}
						/>
					))}
				</LanguageProvider>
			</TRPCReactProvider>,
		);
		expect(html.match(/aria-label="待处理"/g)).toHaveLength(50);
		expect(presets).not.toHaveBeenCalled();
	} finally {
		presets.mockRestore();
	}
});
