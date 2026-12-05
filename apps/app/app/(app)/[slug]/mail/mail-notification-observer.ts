export type MailNotificationItem = {
	id: string;
	threadId: string;
	fromEmail: string;
	fromName: string | null;
	subject: string | null;
};
export type MailNotificationWindow = {
	startedAt?: string;
	after?: string;
	afterId?: string;
};
export type MailNotificationFeed = {
	startedAt: string;
	checkedAt: string;
	nextAfter: string;
	nextAfterId: string | null;
	hasMore: boolean;
	preferenceVersion: number | null;
	items: MailNotificationItem[];
};

export function createMailNotificationObserver({
	read,
	show,
	dismiss,
	visible = () => true,
	listenVisibility,
	interval = 30_000,
}: {
	read: (input: MailNotificationWindow) => Promise<MailNotificationFeed>;
	show: (items: MailNotificationItem[]) => string | number;
	dismiss: (id: string | number) => void;
	visible?: () => boolean;
	listenVisibility?: (listener: () => void) => () => void;
	interval?: number;
}) {
	const listeners = new Set<() => void>();
	const seen = new Set<string>();
	const toasts = new Set<string | number>();
	let window: MailNotificationWindow = {};
	let preferenceVersion: number | null | undefined;
	let status = "idle";
	let generation = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let pending: Promise<void> | undefined;
	let stopVisibility: (() => void) | undefined;

	function emit(value: string) {
		status = value;
		for (const listener of listeners) listener();
	}
	function reset() {
		window = {};
		preferenceVersion = undefined;
		seen.clear();
		for (const id of toasts) dismiss(id);
		toasts.clear();
	}
	function schedule(delay: number) {
		if (timer) clearTimeout(timer);
		if (listeners.size && visible())
			timer = setTimeout(() => void refresh(), delay);
	}
	function refresh(): Promise<void> {
		if (!listeners.size || !visible()) return Promise.resolve();
		if (pending) return pending;
		if (timer) clearTimeout(timer);
		const current = generation;
		const initial = !window.startedAt;
		pending = Promise.resolve().then(async () => {
			let more = false;
			try {
				const feed = await read(window);
				if (generation !== current || !listeners.size || !visible()) return;
				const changed = preferenceVersion !== feed.preferenceVersion;
				if (changed) {
					for (const id of toasts) dismiss(id);
					toasts.clear();
				}
				const fresh: MailNotificationItem[] = [];
				for (const item of feed.items) {
					if (!seen.has(item.id)) fresh.push(item);
					seen.add(item.id);
				}
				while (seen.size > 2000) {
					const oldest = seen.values().next().value;
					if (!oldest) break;
					seen.delete(oldest);
				}
				window = {
					startedAt: feed.startedAt,
					after: feed.nextAfter,
					...(feed.nextAfterId ? { afterId: feed.nextAfterId } : {}),
				};
				preferenceVersion = feed.preferenceVersion;
				more = feed.hasMore;
				if (!initial && !changed && fresh.length) {
					for (const id of toasts) dismiss(id);
					toasts.clear();
					toasts.add(show(fresh));
				}
				emit("watching");
			} catch {
				if (generation !== current || !listeners.size) return;
				reset();
				emit("unavailable");
			} finally {
				if (generation === current) {
					pending = undefined;
					schedule(more ? 1000 : interval);
				}
			}
		});
		return pending;
	}
	function visibilityChanged() {
		generation++;
		pending = undefined;
		if (timer) clearTimeout(timer);
		reset();
		if (visible()) void refresh();
		else emit("idle");
	}
	function subscribe(listener: () => void) {
		listeners.add(listener);
		if (listeners.size === 1) {
			generation++;
			stopVisibility = listenVisibility?.(visibilityChanged);
			void refresh();
		}
		return () => {
			listeners.delete(listener);
			if (!listeners.size) {
				generation++;
				pending = undefined;
				if (timer) clearTimeout(timer);
				stopVisibility?.();
				stopVisibility = undefined;
				reset();
				emit("idle");
			}
		};
	}
	return {
		subscribe,
		refresh,
		getSnapshot: () => status,
		getServerSnapshot: () => "idle",
	};
}
