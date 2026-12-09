import { expect, test } from "bun:test";
import { MailConversationItem } from "@crm/ui/components/mail-conversation-item";
import { renderToStaticMarkup } from "react-dom/server";

const message = {
	collapsed: true,
	from: "info@pangoo.biz",
	email: "info@pangoo.biz",
	date: "12月9日 9:11",
	children: <p>历史邮件正文</p>,
};

test("marks a collapsed history message that contains attachments", () => {
	const html = renderToStaticMarkup(
		<MailConversationItem
			{...message}
			attachments={{ count: 4, label: "4 个附件" }}
		/>,
	);
	expect(html).toContain('data-slot="mail-history-attachments"');
	expect(html).toContain("4 个附件");
	expect(html).toContain(">4<");
});

test("does not add an attachment marker to messages without attachments", () => {
	const html = renderToStaticMarkup(<MailConversationItem {...message} />);
	expect(html).not.toContain("mail-history-attachments");
});
