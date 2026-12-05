import { Button } from "@crm/ui/components/button";
import { useState, useSyncExternalStore } from "react";
import { createScheduleDesktopCheckpoint } from "../lib/schedule-desktop-checkpoint";
import { createScheduleDesktopObserver } from "../lib/schedule-desktop-observer";

const checkpointKey = "aicrm-fixture:schedule-desktop-recovery";

function RecoveryObserver() {
	const [displayed, setDisplayed] = useState(0);
	const [observer] = useState(() =>
		createScheduleDesktopObserver({
			userId: "fixture-recovery-user",
			checkpoint: createScheduleDesktopCheckpoint(
				checkpointKey,
				() => window.localStorage,
			),
			permitted: () => true,
			interval: 60000,
			read: async (input) => {
				const startedAt = input.startedAt ?? new Date().toISOString();
				return {
					userId: "fixture-recovery-user",
					preferenceVersion: 1,
					page: {
						startedAt,
						nextAfter: startedAt,
						nextAfterId: null,
						hasMore: false,
						items: input.startedAt ? [{ id: "fixture-pending" }] : [],
					},
				};
			},
			show: (count) => {
				setDisplayed((value) => value + count);
				return { close: () => {} };
			},
		}),
	);
	const status = useSyncExternalStore(
		observer.subscribe,
		observer.getSnapshot,
		observer.getServerSnapshot,
	);
	return (
		<p role="status">
			状态：{status}；本次模拟展示次数：{displayed}
		</p>
	);
}

export function ScheduleDesktopRecoveryProbe() {
	const [instance, setInstance] = useState(0);
	return (
		<>
			<h2>提醒起点恢复验收</h2>
			<p>
				使用真实浏览器本地存储和生产观察器；提醒数据与展示为模拟，不发送系统通知。
			</p>
			<Button onClick={() => setInstance((value) => value + 1)}>
				重建观察器
			</Button>
			<Button
				onClick={() => {
					createScheduleDesktopCheckpoint(
						checkpointKey,
						() => window.localStorage,
					).save(null);
					setInstance((value) => value + 1);
				}}
			>
				清除测试起点并重建
			</Button>
			<RecoveryObserver key={instance} />
		</>
	);
}
