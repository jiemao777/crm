"use client";

import { Button } from "@crm/ui/components/button";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldTitle,
} from "@crm/ui/components/field";
import { useQuery } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

function status() {
	return typeof Notification === "undefined" || !window.isSecureContext
		? "unsupported"
		: Notification.permission;
}
const permissionListeners = new Set<() => void>();
function refreshPermission() {
	for (const listener of permissionListeners) listener();
}
function subscribe(listener: () => void) {
	permissionListeners.add(listener);
	window.addEventListener("focus", listener);
	document.addEventListener("visibilitychange", listener);
	return () => {
		permissionListeners.delete(listener);
		window.removeEventListener("focus", listener);
		document.removeEventListener("visibilitychange", listener);
	};
}

export function DesktopNotificationPermission() {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const pushKey = useQuery(trpc.mailPush.publicKey.queryOptions());
	const permission = useSyncExternalStore(
		subscribe,
		status,
		() => "unsupported",
	);
	const [busy, setBusy] = useState(false);
	const current = permission;
	const zh = language !== "en";
	const push = Boolean(pushKey.data);
	return (
		<Field orientation="setting">
			<FieldTitle>
				{zh
					? localizeUiText(language, "浏览器桌面通知权限")
					: "Browser notification permission"}
			</FieldTitle>
			<FieldContent>
				<FieldDescription>
					{current === "granted"
						? zh
							? localizeUiText(language, "已允许")
							: "Allowed"
						: current === "denied"
							? zh
								? localizeUiText(
										language,
										"已阻止，请在浏览器网站设置中允许后刷新状态。",
									)
								: "Blocked. Allow notifications in browser site settings, then refresh."
							: current === "unsupported"
								? zh
									? localizeUiText(language, "此浏览器或连接不支持桌面通知。")
									: "This browser or connection does not support desktop notifications."
								: zh
									? localizeUiText(language, "尚未授权")
									: "Permission has not been requested"}
					{zh
						? localizeUiText(
								language,
								push
									? " 应用打开时检查提醒；系统决定是否显示。关闭浏览器后新邮件仍会推送。"
									: " 应用打开时检查提醒；系统决定是否显示。关闭浏览器后的推送需要服务器配置 Web Push 密钥。",
							)
						: push
							? " Reminders are checked while the app is open; display depends on the system. New mail still arrives after the browser closes."
							: " Reminders are checked while the app is open; display depends on the system. Push after closing the browser needs Web Push keys on the server."}
				</FieldDescription>
				<Button
					type="button"
					variant="outline"
					disabled={busy || current === "unsupported"}
					onClick={() => {
						if (current !== "default") {
							refreshPermission();
							return;
						}
						setBusy(true);
						void Notification.requestPermission()
							.then(refreshPermission)
							.catch(refreshPermission)
							.finally(() => setBusy(false));
					}}
				>
					{current === "default"
						? zh
							? localizeUiText(language, "允许桌面通知")
							: "Allow desktop notifications"
						: zh
							? localizeUiText(language, "刷新权限状态")
							: "Refresh permission status"}
				</Button>
			</FieldContent>
		</Field>
	);
}
