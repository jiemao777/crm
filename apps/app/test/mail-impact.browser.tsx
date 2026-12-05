import { Button } from "@crm/ui/components/button";
import {
	MailOrganizationActions,
	MailOrganizationHint,
	MailOrganizationStack,
} from "@crm/ui/components/mail-organization-layout";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MailImpactPreview } from "../app/(app)/[slug]/settings/access/mail-impact-preview";
import { LanguageProvider, useLanguage } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

function MailImpactFixture() {
	const { language } = useLanguage();
	const txt = (zh: string, en: string) => (language === "zh" ? zh : en);
	const queryClient = useQueryClient();
	const trpc = useTRPC();
	const [action, setAction] = useState("Ready");
	const policy = useMutation(
		trpc.access.setEnabled.mutationOptions({
			onError: (error) => setAction(error.message),
		}),
	);
	async function control(path: string, target: "preview" | "detail" | "both") {
		await fetch(path, { method: "POST" });
		setAction(path);
		if (target !== "detail")
			await queryClient.invalidateQueries({
				queryKey: trpc.access.preview.pathKey(),
			});
		if (target !== "preview")
			await queryClient.invalidateQueries({
				queryKey: trpc.access.mailImpact.pathKey(),
			});
	}
	return (
		<MailOrganizationStack>
			<MailOrganizationHint>
				{txt(
					"邮件迁移预览内存验收：真实组件，仅本机合成数据。策略写入会被拒绝。",
					"Mail migration preview memory fixture: actual component, local synthetic data. Policy mutations are rejected.",
				)}
			</MailOrganizationHint>
			<MailOrganizationActions>
				<Button
					variant="outline"
					onClick={() => void control("/preview-error", "preview")}
				>
					{txt("模拟预览失败", "Fail preview")}
				</Button>
				<Button
					variant="outline"
					onClick={() => void control("/detail-error", "detail")}
				>
					{txt("模拟详情撤权", "Revoke detail access")}
				</Button>
				<Button
					variant="outline"
					onClick={() => void control("/change-fingerprint", "detail")}
				>
					{txt("模拟指纹变化", "Change fingerprint")}
				</Button>
				<Button
					variant="outline"
					onClick={() => void control("/slow-refresh", "both")}
				>
					{txt("慢速刷新验收", "Slow refresh")}
				</Button>
				<Button
					variant="outline"
					onClick={() => void control("/restore", "both")}
				>
					{txt("恢复内存查询", "Restore queries")}
				</Button>
			</MailOrganizationActions>
			<output id="mail-impact-fixture-action">{action}</output>
			<MailImpactPreview
				isOwner
				policyPending={policy.isPending}
				onSwitch={(input) => policy.mutate(input)}
			/>
		</MailOrganizationStack>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Mail impact fixture root is missing.");
createRoot(root).render(
	<LanguageProvider
		initialLanguage={root.dataset.language === "en" ? "en" : "zh"}
	>
		<TRPCReactProvider>
			<MailImpactFixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
