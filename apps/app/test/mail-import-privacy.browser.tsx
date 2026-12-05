import { Button } from "@crm/ui/components/button";
import {
	MailOrganizationActions,
	MailOrganizationHint,
	MailOrganizationStack,
} from "@crm/ui/components/mail-organization-layout";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MailImportDialog } from "../app/(app)/[slug]/mail/mail-import-dialog";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

function ImportPrivacyFixture() {
	const [open, setOpen] = useState(true);
	const [action, setAction] = useState("初始内存状态");
	const queries = useQueryClient();
	const trpc = useTRPC();
	async function control(mode: string) {
		await fetch("/control", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ mode }),
		});
		await Promise.all([
			queries.invalidateQueries({ queryKey: trpc.access.me.pathKey() }),
			queries.invalidateQueries({
				queryKey: trpc.mailOrganization.list.pathKey(),
			}),
			queries.invalidateQueries({ queryKey: trpc.mailImport.pathKey() }),
		]);
		setAction(mode);
	}
	return (
		<MailOrganizationStack>
			<MailOrganizationHint>
				真实导入组件的隐私验收；仅本机内存数据，不连接数据库或邮件服务。
			</MailOrganizationHint>
			<MailOrganizationActions>
				<Button onClick={() => setOpen(true)}>打开导入界面</Button>
				{(
					[
						["jobs-forbidden", "拒绝任务查询"],
						["org-forbidden", "拒绝账户查询"],
						["ledger-forbidden", "拒绝逐条查询"],
						["jobs-error", "任务查询失败"],
						["org-error", "账户查询失败"],
						["ledger-error", "逐条查询失败"],
						["member", "切换内存成员"],
						["slow-ledger", "逐条查询延迟"],
						["slow-history", "历史查询延迟"],
						["history", "生成完整任务历史"],
						["bump-version", "变更任务版本"],
						["remove-job", "移除首个任务"],
						["remove-history-cursor", "移除历史页游标任务"],
						["write-off", "关闭写权限"],
						["empty-identity", "移除当前身份"],
						["restore", "恢复内存查询"],
					] as const
				).map(([mode, label]) => (
					<Button
						key={mode}
						variant="outline"
						onClick={() => void control(mode)}
					>
						{label}
					</Button>
				))}
			</MailOrganizationActions>
			<output id="mail-import-privacy-action">{action}</output>
			<MailImportDialog open={open} onOpenChange={setOpen} />
		</MailOrganizationStack>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Mail import privacy fixture root is missing.");
createRoot(root).render(
	<LanguageProvider
		initialLanguage={root.dataset.language === "en" ? "en" : "zh"}
	>
		<TRPCReactProvider>
			<ImportPrivacyFixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
