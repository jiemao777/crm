"use client";

import { Alert, AlertDescription, AlertTitle } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { BellRing } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import {
	requestNotificationPermission,
	useNotificationPermission,
} from "@/lib/notification-permission";
import { localizeUiText } from "@/lib/ui-text";

export function MailNotificationPrompt() {
	const { language } = useLanguage();
	const permission = useNotificationPermission();
	const [busy, setBusy] = useState(false);
	const [dismissed, setDismissed] = useState(false);
	if (permission !== "default" || dismissed) return null;
	return (
		<Alert variant="settings">
			<BellRing />
			<AlertTitle>
				{localizeUiText(
					language,
					"开启新邮件桌面提醒",
					"Turn on new mail notifications",
				)}
			</AlertTitle>
			<AlertDescription>
				{localizeUiText(
					language,
					"点击「开启提醒」后，在浏览器弹出的询问里选择「允许」。每台电脑只需操作一次。",
					"Choose Allow when the browser asks. Needed once per computer.",
				)}
			</AlertDescription>
			<div className="flex gap-2 pt-1 group-has-[>svg]/alert:col-start-2">
				<Button
					size="sm"
					disabled={busy}
					onClick={() => {
						setBusy(true);
						void requestNotificationPermission()
							.catch(() => undefined)
							.finally(() => setBusy(false));
					}}
				>
					{localizeUiText(language, "开启提醒", "Turn on")}
				</Button>
				<Button size="sm" variant="ghost" onClick={() => setDismissed(true)}>
					{localizeUiText(language, "稍后", "Later")}
				</Button>
			</div>
		</Alert>
	);
}
