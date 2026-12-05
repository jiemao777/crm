"use client";

import { SplitButton } from "@crm/ui/components/split-button";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { CreateCompanySheet } from "./create-company-sheet";

export function CreateCompanyActions() {
	const { language } = useLanguage();
	const access = useAccess();
	const url = useWorkspaceUrl();
	const trpc = useTRPC();
	const ai = useQuery(trpc.settings.aiStatus.queryOptions());
	if (!access.can("company", "create")) return null;
	return (
		<>
			<CreateCompanySheet showTrigger={false} />
			<SplitButton
				label={language === "en" ? "New customer" : "新建客户"}
				href={url("/companies?new=true")}
				menuLabel={language === "en" ? "More create actions" : "更多新建操作"}
				items={[
					...(ai.data?.enabled === false
						? []
						: [
								{
									label: localizeUiText(
										language,
										"AI 新建客户",
										"Create with AI",
									),
									href: url("/companies?new=true&createAi=true"),
								},
							]),
					{
						label: language === "en" ? "Import customers" : "导入客户",
						href: url("/companies/config?tab=import"),
					},
				]}
			/>
		</>
	);
}
