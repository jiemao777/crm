export const DESKTOP_MAIL_KINDS = [
	"newMail",
	"pendingMail",
	"sendFailure",
] as const;
export type DesktopMailKind = (typeof DESKTOP_MAIL_KINDS)[number];
export type DesktopMailItem = {
	id: string;
	threadId?: string;
	fromEmail?: string;
	fromName?: string | null;
	subject?: string | null;
};
export type DesktopMailWindow = {
	startedAt?: string;
	after?: string;
	afterId?: string;
};
export type DesktopMailPage = {
	startedAt: string;
	nextAfter: string;
	nextAfterId: string | null;
	hasMore: boolean;
	items: DesktopMailItem[];
};
export type DesktopMailFeed = {
	userId: string;
	preferenceVersion: number | null;
	unread?: number;
	feeds: Record<DesktopMailKind, DesktopMailPage | null>;
};
export type DesktopMailNotice = {
	kind: DesktopMailKind;
	count: number;
	unread: number;
	items: DesktopMailItem[];
};
export type DesktopMailNoticeHandle = { close(): void };

export function createDesktopMailObserver(options: {
	userId: string;
	read: (
		windows: Partial<Record<DesktopMailKind, DesktopMailWindow>>,
	) => Promise<DesktopMailFeed>;
	permitted: () => boolean;
	show: (notice: DesktopMailNotice) => DesktopMailNoticeHandle;
	interval?: number;
	stackLimit?: number;
}) {
	const listeners = new Set<() => void>();
	const seen = new Set<string>();
	const notices = new Map<DesktopMailKind, DesktopMailNoticeHandle>();
	const stacked: DesktopMailNoticeHandle[] = [];
	let windows: Partial<Record<DesktopMailKind, DesktopMailWindow>> = {};
	let version: number | null | undefined;
	let generation = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let pending: Promise<void> | undefined;
	let status = "idle";
	function emit(value: string) {
		status = value;
		for (const listener of listeners) listener();
	}
	function close() {
		for (const notice of notices.values()) notice.close();
		notices.clear();
		for (const notice of stacked) notice.close();
		stacked.length = 0;
	}
	function reset() {
		close();
		windows = {};
		version = undefined;
		seen.clear();
	}
	function track(kind: DesktopMailKind, handle: DesktopMailNoticeHandle) {
		if (kind !== "newMail") {
			notices.set(kind, handle);
			return;
		}
		stacked.push(handle);
		while (stacked.length > (options.stackLimit ?? 6)) stacked.shift()?.close();
	}
	function refresh(): Promise<void> {
		if (!listeners.size) return Promise.resolve();
		if (pending) return pending;
		if (timer) clearTimeout(timer);
		if (!options.permitted()) {
			reset();
			emit("permission-required");
			timer = setTimeout(() => void refresh(), options.interval ?? 30_000);
			return Promise.resolve();
		}
		const current = generation;
		pending = Promise.resolve().then(async () => {
			let more = false;
			let deliveryFailed = false;
			try {
				const feed = await options.read(windows);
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
				if (changed) reset();
				for (const kind of DESKTOP_MAIL_KINDS) {
					const page = feed.feeds[kind];
					if (!page) {
						delete windows[kind];
						notices.get(kind)?.close();
						notices.delete(kind);
						continue;
					}
					const initial = !windows[kind]?.startedAt;
					const fresh = page.items.filter(
						(item) => !seen.has(`${kind}:${item.id}`),
					);
					if (!initial && !changed && fresh.length) {
						try {
							if (kind !== "newMail") notices.get(kind)?.close();
							track(
								kind,
								options.show({
									kind,
									count: fresh.length,
									unread: feed.unread ?? 0,
									items: fresh,
								}),
							);
						} catch {
							deliveryFailed = true;
							continue;
						}
					}
					for (const item of page.items) seen.add(`${kind}:${item.id}`);
					windows[kind] = {
						startedAt: page.startedAt,
						after: page.nextAfter,
						...(page.nextAfterId ? { afterId: page.nextAfterId } : {}),
					};
					more ||= page.hasMore;
				}
				while (seen.size > 2000) {
					const oldest = seen.values().next().value;
					if (oldest === undefined) break;
					seen.delete(oldest);
				}
				version = feed.preferenceVersion;
				emit(deliveryFailed ? "unavailable" : "watching");
			} catch {
				if (current !== generation || !listeners.size) return;
				close();
				emit("unavailable");
			} finally {
				if (current === generation && listeners.size) {
					pending = undefined;
					timer = setTimeout(
						() => void refresh(),
						more ? 1000 : (options.interval ?? 30_000),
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
				void refresh();
			}
			return () => {
				listeners.delete(listener);
				if (!listeners.size) {
					generation++;
					pending = undefined;
					if (timer) clearTimeout(timer);
					reset();
					emit("idle");
				}
			};
		},
	};
}
