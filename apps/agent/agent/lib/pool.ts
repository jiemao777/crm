export function collapsing<A extends unknown[]>(
	run: (...args: A) => Promise<void>,
): (...args: A) => Promise<void> {
	let active: Promise<void> | null = null;
	let trailing: A | null = null;

	async function drain(first: A) {
		let next: A | null = first;
		let failure: { error: unknown } | null = null;

		while (next) {
			try {
				await run(...next);
			} catch (error) {
				failure ??= { error };
			}
			next = trailing;
			trailing = null;
		}
		active = null;
		if (failure) throw failure.error;
	}

	return (...args) => {
		if (active) {
			trailing = args;
			return active;
		}

		let resolveBatch!: (work: Promise<void>) => void;
		const batch = new Promise<void>((resolve) => {
			resolveBatch = resolve;
		});
		active = batch;
		resolveBatch(drain(args));
		return batch;
	};
}

export async function waitForWorkers(
	workers: Promise<unknown>[],
): Promise<void> {
	for (const result of await Promise.allSettled(workers)) {
		if (result.status === "rejected") throw result.reason;
	}
}

export async function runLimited<T>(
	concurrency: number,
	items: readonly T[],
	run: (item: T) => Promise<void>,
): Promise<void> {
	const width = Math.max(1, Math.min(concurrency, items.length));
	const queue = items[Symbol.iterator]();

	const workers = Array.from({ length: width }, async () => {
		for (const item of queue) await run(item);
	});

	await waitForWorkers(workers);
}
