export type SavedDraftIdentity = { id: string; contentVersion: string };

export function createDraftSaveSession<T>(
	initial: SavedDraftIdentity | null,
	persist: (
		form: T,
		identity: SavedDraftIdentity | null,
	) => Promise<SavedDraftIdentity>,
) {
	let identity = initial;
	let failure: unknown;
	let paused = false;
	let pending: Promise<void> = Promise.resolve();
	return {
		save(form: T) {
			const result = pending.then(async () => {
				if (paused) throw failure;
				try {
					const saved = await persist(form, identity);
					identity = saved;
					return saved;
				} catch (error) {
					failure = error;
					paused = true;
					throw error;
				}
			});
			pending = result.then(
				() => undefined,
				() => undefined,
			);
			return result;
		},
		commit(expected: SavedDraftIdentity, next: SavedDraftIdentity) {
			if (paused) throw failure;
			if (
				!identity ||
				identity.id !== expected.id ||
				identity.contentVersion !== expected.contentVersion ||
				next.id !== expected.id
			)
				throw new Error("The draft identity changed during this operation.");
			identity = next;
		},
		pause(error: unknown) {
			failure = error;
			paused = true;
		},
		retry() {
			paused = false;
		},
		settled() {
			return pending;
		},
	};
}
