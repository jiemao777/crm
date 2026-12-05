"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { createMailNotificationObserver } from "./mail-notification-observer";

export function MailNotifications() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const { language } = useLanguage();
	const [observer] = useState(() =>
		createMailNotificationObserver({
			read: async (input) => {
				const options = trpc.mailSettings.notifications.queryOptions(input);
				try {
					return await queryClient.fetchQuery({
						...options,
						staleTime: 0,
						retry: false,
						gcTime: 0,
					});
				} finally {
					queryClient.removeQueries({
						queryKey: options.queryKey,
						exact: true,
					});
				}
			},
			show: (items) => {
				const first = items[0];
				if (!first) throw new Error("New mail notification has no message.");
				return toast.info(
					language !== "en"
						? localizeUiText(language, {
								parts: ["收到 ", " 封新邮件"],
								values: [items.length],
							})
						: `${items.length} new mail message${items.length === 1 ? "" : "s"}`,
					{
						description: `${first.fromName || first.fromEmail} · ${first.subject || (language !== "en" ? localizeUiText(language, "无主题") : "No subject")}`,
						duration: 6000,
					},
				);
			},
			dismiss: (id) => toast.dismiss(id),
			visible: () => document.visibilityState === "visible",
			listenVisibility: (listener) => {
				document.addEventListener("visibilitychange", listener);
				return () => document.removeEventListener("visibilitychange", listener);
			},
		}),
	);
	useSyncExternalStore(
		observer.subscribe,
		observer.getSnapshot,
		observer.getServerSnapshot,
	);
	return null;
}
