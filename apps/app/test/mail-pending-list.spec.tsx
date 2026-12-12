import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MailPendingList } from "../app/(app)/[slug]/mail/mail-pending-list";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

test("completed conversations are grouped by the displayed update time, not the message date", () => {
	const noop = () => {};
	const html = renderToStaticMarkup(
		<TRPCReactProvider>
			<LanguageProvider initialLanguage="zh">
				<MailPendingList
					data={{
						total: 1,
						page: 1,
						pages: 1,
						counts: { needs: 0, done: 1, scheduled: 0 },
						rows: [
							{
								threadId: "one",
								ownerId: "owner",
								status: "DONE",
								version: 1,
								updatedAt: "2024-06-30T16:30:00Z",
								snoozedUntil: null,
								followUpAt: null,
								company: null,
								message: {
									id: "message",
									attachments: [],
									subject: "Quote",
									fromName: "A",
									fromEmail: "a@example.com",
									snippet: null,
									sentAt: "2024-04-01T00:00:00Z",
									isRead: true,
									starred: false,
									pinned: false,
								},
							},
						],
					}}
					view="done"
					customersOnly={false}
					search=""
					selected={null}
					selection={[]}
					timeZone="Asia/Shanghai"
					loading={false}
					canUpdate={true}
					onView={noop}
					onCustomers={noop}
					onSearch={noop}
					onPage={noop}
					onSelection={noop}
					onOpen={noop}
					onRefresh={noop}
					actions={null}
				/>
			</LanguageProvider>
		</TRPCReactProvider>,
	);
	expect(html).toContain("2024年07月");
	expect(html).toContain("2024-07-01 00:30");
	expect(html).not.toContain("2024年04月");
});
