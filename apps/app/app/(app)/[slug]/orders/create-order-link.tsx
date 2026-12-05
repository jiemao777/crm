"use client";

import Add from "@carbon/icons-react/es/Add";
import { Button } from "@crm/ui/components/button";
import { Icon } from "@crm/ui/components/icon";
import { IntentLink } from "@/components/intent-link";
import { useLanguage } from "@/lib/i18n";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

export function CreateOrderLink() {
	const { t } = useLanguage();
	const { can } = useAccess();
	const workspaceUrl = useWorkspaceUrl();

	if (!can("company", "read") || !can("company", "update")) return null;
	return (
		<Button asChild>
			<IntentLink href={workspaceUrl("/orders/create")}>
				<Icon icon={Add} data-icon="inline-start" />
				{t("order.newSalesOrder")}
			</IntentLink>
		</Button>
	);
}
