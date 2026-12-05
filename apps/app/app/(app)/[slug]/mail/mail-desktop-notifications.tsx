"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { useLanguage } from "@/lib/i18n";
import { createScheduleDesktopLeader } from "@/lib/schedule-desktop-leader";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { createDesktopMailObserver } from "./mail-desktop-observer";
import { mailNotificationIcon } from "./mail-notification-icon";

const OPEN_NOTIFICATIONS = 5;

export function MailDesktopNotifications({
	userId,
	slug,
}: {
	userId: string;
	slug: string;
}) {
	return (
		<DesktopLeader key={`${userId}:${slug}`} userId={userId} slug={slug} />
	);
}

function DesktopLeader({ userId, slug }: { userId: string; slug: string }) {
	const { language } = useLanguage();
	const [lease] = useState(() =>
		createScheduleDesktopLeader(async (signal, hold) => {
			if (!navigator.locks) {
				await hold();
				return;
			}
			await navigator.locks.request(
				`aicrm:mail-desktop:${userId}`,
				{ signal },
				hold,
			);
		}),
	);
	const active = useSyncExternalStore(
		lease.subscribe,
		lease.getSnapshot,
		lease.getServerSnapshot,
	);
	return active ? (
		<DesktopObserver
			key={`${userId}:${slug}:${language}`}
			userId={userId}
			slug={slug}
		/>
	) : null;
}

function DesktopObserver({ userId, slug }: { userId: string; slug: string }) {
	const router = useRouter();
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const [observer] = useState(() => {
		const open: Notification[] = [];
		return createDesktopMailObserver({
			userId,
			permitted: () =>
				typeof Notification !== "undefined" &&
				window.isSecureContext &&
				Notification.permission === "granted",
			read: async (input) => {
				const options =
					trpc.mailSettings.desktopNotifications.queryOptions(input);
				try {
					return await client.fetchQuery({
						...options,
						staleTime: 0,
						retry: false,
						gcTime: 0,
					});
				} finally {
					client.removeQueries({ queryKey: options.queryKey, exact: true });
				}
			},
			show: ({ kind, count, unread, items }) => {
				if (kind === "newMail") {
					const opened: Notification[] = [];
					try {
						for (const item of items) {
							const notice = new Notification(
								item.fromName?.trim() ||
									item.fromEmail?.trim() ||
									localizeUiText(language, "新邮件", "New mail"),
								{
									body:
										item.subject?.trim() ||
										localizeUiText(language, "无主题", "No subject"),
									tag: `aicrm:${userId}:mail:${item.id}`,
									icon: mailNotificationIcon(unread),
									badge: mailNotificationIcon(unread),
								},
							);
							notice.onclick = () => {
								window.focus();
								router.push(
									item.threadId
										? `/${encodeURIComponent(slug)}/mail?thread=${encodeURIComponent(item.threadId)}`
										: `/${encodeURIComponent(slug)}/mail`,
								);
								notice.close();
							};
							opened.push(notice);
							open.push(notice);
						}
					} catch (error) {
						for (const notice of opened) notice.close();
						throw error;
					}
					while (open.length > OPEN_NOTIFICATIONS) open.shift()?.close();
					return {
						close: () => {
							for (const notice of opened) notice.close();
						},
					};
				}
				const titles =
					language !== "en"
						? {
								pendingMail: localizeUiText(language, "待处理邮件"),
								sendFailure: localizeUiText(language, "发送失败"),
							}
						: {
								pendingMail: "Mail requiring attention",
								sendFailure: "Send failure",
							};
				const notice = new Notification(`AIcrm · ${titles[kind]} (${count})`, {
					body:
						language !== "en"
							? localizeUiText(language, "打开 AIcrm 查看详情")
							: "Open AIcrm to view details",
					icon: mailNotificationIcon(0),
					badge: mailNotificationIcon(0),
					tag: `aicrm:${userId}:${kind}`,
				});
				notice.onclick = () => {
					window.focus();
					const query =
						kind === "pendingMail" ? "?queue=all" : "?recovery=failed";
					router.push(`/${encodeURIComponent(slug)}/mail${query}`);
					notice.close();
				};
				return { close: () => notice.close() };
			},
		});
	});
	useSyncExternalStore(
		observer.subscribe,
		observer.getSnapshot,
		observer.getServerSnapshot,
	);
	return null;
}
