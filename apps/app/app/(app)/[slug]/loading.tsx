"use client";

import { Spinner } from "@crm/ui/components/spinner";
import { useLanguage } from "@/lib/i18n";

export default function WorkspaceLoading() {
	const { t } = useLanguage();
	return (
		<div
			data-slot="workspace-loading"
			role="status"
			aria-live="polite"
			className="flex min-h-0 min-w-0 flex-1 items-center justify-center gap-2 p-6 text-sm text-muted-foreground"
		>
			<Spinner aria-hidden="true" />
			<span>{t("common.loading")}</span>
		</div>
	);
}
