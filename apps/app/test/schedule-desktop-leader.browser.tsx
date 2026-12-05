import { Button } from "@crm/ui/components/button";
import { useState, useSyncExternalStore } from "react";
import { createScheduleDesktopLeader } from "../lib/schedule-desktop-leader";

function Lease() {
	const [lease] = useState(() =>
		createScheduleDesktopLeader(async (signal, hold) => {
			if (!navigator.locks) throw new Error("Web Locks unavailable");
			await navigator.locks.request(
				"aicrm-fixture:schedule-desktop-leader",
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
	return <p role="status">{active ? "本页持有通知锁" : "本页等待通知锁"}</p>;
}

export function ScheduleDesktopLeaderProbe() {
	const [mounted, setMounted] = useState(true);
	return (
		<>
			<h2>通知协调验收</h2>
			<p>此页面只核验浏览器锁，不显示系统通知、不连接数据库。</p>
			<Button onClick={() => setMounted(!mounted)}>
				{mounted ? "停止本页协调" : "启动本页协调"}
			</Button>
			{mounted ? <Lease /> : <p role="status">本页已停止协调</p>}
		</>
	);
}
