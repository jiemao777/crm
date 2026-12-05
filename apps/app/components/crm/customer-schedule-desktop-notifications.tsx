"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { useLanguage } from "@/lib/i18n";
import { createScheduleDesktopCheckpoint } from "@/lib/schedule-desktop-checkpoint";
import { createScheduleDesktopLeader } from "@/lib/schedule-desktop-leader";
import { createScheduleDesktopObserver } from "@/lib/schedule-desktop-observer";
import { useTRPC } from "@/lib/trpc/client";

export function CustomerScheduleDesktopNotifications({
	userId,
	slug,
}: {
	userId: string;
	slug: string;
}) {
	return <Leader key={`${userId}:${slug}`} userId={userId} slug={slug} />;
}

function Leader({ userId, slug }: { userId: string; slug: string }) {
	const { language } = useLanguage();
	const [lease] = useState(() =>
		createScheduleDesktopLeader(async (signal, hold) => {
			if (!navigator.locks) {
				await hold();
				return;
			}
			await navigator.locks.request(
				`aicrm:schedule-desktop:${userId}`,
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
		<Observer
			key={`${userId}:${slug}:${language}`}
			userId={userId}
			slug={slug}
		/>
	) : null;
}

function Observer({ userId, slug }: { userId: string; slug: string }) {
	const router = useRouter();
	const trpc = useTRPC();
	const client = useQueryClient();
	const acknowledge = useMutation(
		trpc.companies.acknowledgeScheduleDesktop.mutationOptions(),
	);
	const { language } = useLanguage();
	const [observer] = useState(() =>
		createScheduleDesktopObserver({
			userId,
			checkpoint: createScheduleDesktopCheckpoint(
				`aicrm:schedule-desktop-window:${encodeURIComponent(userId)}:${encodeURIComponent(slug)}`,
				() => window.localStorage,
			),
			acknowledge: (ids) => acknowledge.mutateAsync({ ids }),
			permitted: () =>
				typeof Notification !== "undefined" &&
				window.isSecureContext &&
				Notification.permission === "granted",
			read: async (input) => {
				const options =
					trpc.companies.scheduleDesktopNotifications.queryOptions({
						...input,
						acknowledgedDelivery: true,
					});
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
			show: (count) => {
				const notice = new Notification(
					`AIcrm · ${language === "zh" ? "日程提醒" : "Schedule reminders"} (${count})`,
					{
						body:
							language === "zh"
								? "打开工作台查看日程提醒"
								: "Open the workbench to view schedule reminders",
						tag: `aicrm:${userId}:schedules`,
					},
				);
				notice.onclick = () => {
					window.focus();
					router.push(`/${encodeURIComponent(slug)}#schedule-reminders`);
					notice.close();
				};
				return notice;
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
