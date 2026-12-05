"use client";

import { Button } from "@crm/ui/components/button";
import { ToggleGroup, ToggleGroupItem } from "@crm/ui/components/toggle-group";
import { useUiStyle } from "@crm/ui/hooks/use-ui-style";
import { Mail, Users } from "lucide-react";
import Link from "next/link";
import { useQueryState } from "nuqs";
import { useLanguage } from "@/lib/i18n";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import {
	OVERVIEW_SCOPES,
	type OverviewScope,
	overviewParsers,
} from "./overview-search-params";

function isScope(value: string): value is OverviewScope {
	return (OVERVIEW_SCOPES as readonly string[]).includes(value);
}

export function OverviewScopeToggle() {
	const { t } = useLanguage();
	const [scope, setScope] = useQueryState("scope", overviewParsers.scope);
	const { uiStyle } = useUiStyle();
	const url = useWorkspaceUrl();
	const access = useAccess();
	const labels: Record<OverviewScope, string> = {
		me: t("dashboard.me"),
		everyone: t("dashboard.everyone"),
	};

	return (
		<div className="flex flex-wrap items-center gap-2">
			{uiStyle === "lark" ? (
				<>
					{!access.pending && access.can("mail", "read") ? (
						<Button asChild size="sm">
							<Link href={url("/mail")}>
								<Mail className="size-3.5" aria-hidden />
								进入邮箱
							</Link>
						</Button>
					) : null}
					{!access.pending && access.can("company", "read") ? (
						<Button asChild size="sm" variant="outline">
							<Link href={url("/companies")}>
								<Users className="size-3.5" aria-hidden />
								客户列表
							</Link>
						</Button>
					) : null}
				</>
			) : null}
			<ToggleGroup
				type="single"
				variant="outline"
				size="sm"
				spacing={0}
				value={scope}
				onValueChange={(next) => {
					if (isScope(next)) void setScope(next);
				}}
				aria-label={t("dashboard.scopeLabel")}
			>
				{OVERVIEW_SCOPES.map((value) => (
					<ToggleGroupItem key={value} value={value}>
						{labels[value]}
					</ToggleGroupItem>
				))}
			</ToggleGroup>
		</div>
	);
}
