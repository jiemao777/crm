import { Button } from "@crm/ui/components/button";
import { FieldLegend, FieldSet } from "@crm/ui/components/field";
import {
	type MailReplyAction,
	MailReplyActions,
} from "@crm/ui/components/mail-reply-actions";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MailSharing } from "../app/(app)/[slug]/settings/connections/mail-sharing";
import { LanguageProvider, useLanguage } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

const scenarios = [
	{
		id: "own",
		zh: "本人邮件",
		en: "Own mail",
		canReply: true,
		canSend: true,
		pending: false,
		canManage: true,
	},
	{
		id: "read-only",
		zh: "只读共享",
		en: "Read-only share",
		canReply: false,
		canSend: true,
		pending: false,
		canManage: false,
	},
	{
		id: "delegated",
		zh: "获授权代发",
		en: "Delegated sender",
		canReply: true,
		canSend: true,
		pending: false,
		canManage: false,
	},
	{
		id: "pending",
		zh: "正在准备草稿",
		en: "Preparing draft",
		canReply: true,
		canSend: true,
		pending: true,
		canManage: false,
	},
	{
		id: "no-send",
		zh: "发件功能不可用",
		en: "Sending unavailable",
		canReply: true,
		canSend: false,
		pending: false,
		canManage: true,
	},
	{
		id: "read-only-no-send",
		zh: "只读且不可发信",
		en: "Read-only without sending",
		canReply: false,
		canSend: false,
		pending: false,
		canManage: false,
	},
] as const;

function ReplyFixture() {
	const { language, t } = useLanguage();
	const [selected, setSelected] = useState<(typeof scenarios)[number]>(
		scenarios[0],
	);
	const [actions, setActions] = useState<
		{ placement: string; action: MailReplyAction }[]
	>([]);
	return (
		<>
			<FieldSet>
				<FieldLegend>
					{language === "zh" ? "权限场景" : "Permission scenarios"}
				</FieldLegend>
				{scenarios.map((scenario) => (
					<Button
						key={scenario.id}
						onClick={() => {
							setSelected(scenario);
							setActions([]);
						}}
					>
						{language === "zh" ? scenario.zh : scenario.en}
					</Button>
				))}
			</FieldSet>
			<output data-testid="permission-state">{JSON.stringify(selected)}</output>
			{(["top", "bottom"] as const).map((placement) => (
				<MailReplyActions
					key={placement}
					placement={placement}
					label={placement === "top" ? "顶部回复操作" : "正文末尾回复操作"}
					labels={{
						reply: t("mail.reply"),
						"reply-all": t("mail.replyAll"),
						forward: t("mail.forward"),
					}}
					canReply={selected.canReply}
					canSend={selected.canSend}
					pending={selected.pending}
					disabledReasons={{
						readOnly: t("mailSharing.readOnly"),
						sendingUnavailable: t("mail.sendingUnavailable"),
					}}
					onAction={(action) =>
						setActions((current) => [...current, { placement, action }])
					}
				/>
			))}
			<output data-testid="reply-actions">{JSON.stringify(actions)}</output>
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
const language = root.dataset.language === "en" ? "en" : "zh";
const sharing = root.dataset.page === "sharing";

createRoot(root).render(
	<LanguageProvider initialLanguage={language}>
		{sharing ? (
			<TRPCReactProvider>
				<MailSharing userId="fixture-owner" />
			</TRPCReactProvider>
		) : (
			<ReplyFixture />
		)}
	</LanguageProvider>,
);
