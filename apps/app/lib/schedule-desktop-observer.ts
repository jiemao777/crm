export type ScheduleDesktopWindow = {
	startedAt?: string;
	after?: string;
	afterId?: string;
};
export type ScheduleDesktopFeed = {
	userId: string;
	preferenceVersion: number | null;
	page: {
		startedAt: string;
		nextAfter: string;
		nextAfterId: string | null;
		hasMore: boolean;
		items: { id: string }[];
	} | null;
};

export type ScheduleDesktopCheckpoint = {
	startedAt: string;
	preferenceVersion: number | null;
};

export function createScheduleDesktopObserver(options: {
	userId: string;
	permitted: () => boolean;
	read: (window: ScheduleDesktopWindow) => Promise<ScheduleDesktopFeed>;
	show: (count: number) => { close: () => void };
	acknowledge?: (ids: string[]) => Promise<unknown>;
	checkpoint?: {
		load: () => ScheduleDesktopCheckpoint | null;
		save: (value: ScheduleDesktopCheckpoint | null) => void;
	};
	interval?: number;
}) {
	const listeners = new Set<() => void>();
	const seen = new Set<string>();
	const unconfirmed = new Set<string>();
	let window: ScheduleDesktopWindow = {};
	let version: number | null | undefined;
	let notice: { close: () => void } | undefined;
	let generation = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let pending: Promise<void> | undefined;
	let status = "idle";
	function emit(value: string) {
		status = value;
		for (const listener of listeners) listener();
	}
	function reset(clearCheckpoint = true) {
		if (clearCheckpoint) options.checkpoint?.save(null);
		notice?.close();
		notice = undefined;
		window = {};
		version = undefined;
		seen.clear();
		unconfirmed.clear();
	}
	function refresh(): Promise<void> {
		if (!listeners.size) return Promise.resolve();
		if (pending) return pending;
		if (timer) clearTimeout(timer);
		if (!options.permitted()) {
			reset();
			emit("permission-required");
			timer = setTimeout(() => void refresh(), options.interval ?? 15000);
			return Promise.resolve();
		}
		const current = generation;
		pending = Promise.resolve().then(async () => {
			let more = false;
			try {
				const feed = await options.read(window);
				if (current !== generation || !listeners.size) return;
				if (feed.userId !== options.userId || !options.permitted()) {
					reset();
					emit("unavailable");
					return;
				}
				const changed = version !== feed.preferenceVersion;
				if (changed && version !== undefined) {
					reset();
					more = true;
					emit("watching");
					return;
				}
				const initial = !window.startedAt;
				if (!feed.page) {
					reset();
					version = feed.preferenceVersion;
					emit("disabled");
					return;
				}
				const unseen = feed.page.items.filter((item) => !seen.has(item.id));
				options.checkpoint?.save({
					startedAt: feed.page.startedAt,
					preferenceVersion: feed.preferenceVersion,
				});
				if (!initial && !changed && unseen.length) {
					notice?.close();
					notice = options.show(unseen.length);
					for (const item of unseen) {
						seen.add(item.id);
						if (options.acknowledge) unconfirmed.add(item.id);
					}
				}
				if (options.acknowledge && unconfirmed.size) {
					const ids = [...unconfirmed].slice(0, 200);
					try {
						await options.acknowledge(ids);
					} catch {
						if (current === generation && listeners.size)
							emit("delivery-pending");
						return;
					}
					if (current !== generation || !listeners.size) return;
					for (const id of ids) {
						unconfirmed.delete(id);
						seen.delete(id);
					}
				}
				window = {
					startedAt: feed.page.startedAt,
					after: feed.page.nextAfter,
					...(feed.page.nextAfterId ? { afterId: feed.page.nextAfterId } : {}),
				};
				more = feed.page.hasMore;
				while (!options.acknowledge && seen.size > 3000) {
					const oldest = seen.values().next().value;
					if (oldest === undefined) break;
					seen.delete(oldest);
				}
				version = feed.preferenceVersion;
				emit("watching");
			} catch {
				if (current === generation && listeners.size) {
					notice?.close();
					notice = undefined;
					emit("unavailable");
				}
			} finally {
				if (current === generation && listeners.size) {
					pending = undefined;
					timer = setTimeout(
						() => void refresh(),
						more ? 1000 : (options.interval ?? 15000),
					);
				}
			}
		});
		return pending;
	}
	return {
		refresh,
		getSnapshot: () => status,
		getServerSnapshot: () => "idle",
		subscribe(listener: () => void) {
			listeners.add(listener);
			if (listeners.size === 1) {
				generation++;
				const checkpoint = options.checkpoint?.load();
				if (checkpoint) {
					window = {
						startedAt: checkpoint.startedAt,
						after: checkpoint.startedAt,
					};
					version = checkpoint.preferenceVersion;
				}
				void refresh();
			}
			return () => {
				listeners.delete(listener);
				if (!listeners.size) {
					generation++;
					pending = undefined;
					if (timer) clearTimeout(timer);
					reset(false);
					emit("idle");
				}
			};
		},
	};
}
