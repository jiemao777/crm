export function createScheduleDesktopLeader(
	acquire: (signal: AbortSignal, hold: () => Promise<void>) => Promise<void>,
) {
	const listeners = new Set<() => void>();
	let leader = false;
	let generation = 0;
	let controller: AbortController | undefined;
	let release: (() => void) | undefined;
	const emit = () => {
		for (const listener of listeners) listener();
	};
	return {
		getSnapshot: () => leader,
		getServerSnapshot: () => false,
		subscribe(listener: () => void) {
			listeners.add(listener);
			if (listeners.size === 1) {
				const current = ++generation;
				controller = new AbortController();
				void acquire(controller.signal, async () => {
					if (current !== generation || !listeners.size) return;
					const held = new Promise<void>((resolve) => {
						release = resolve;
					});
					leader = true;
					emit();
					await held;
					if (current === generation) {
						leader = false;
						emit();
					}
				}).catch(() => {
					if (current === generation) {
						leader = false;
						emit();
					}
				});
			}
			return () => {
				listeners.delete(listener);
				if (!listeners.size) {
					generation++;
					controller?.abort();
					release?.();
					release = undefined;
					leader = false;
				}
			};
		},
	};
}
