export type CustomerListPreference = {
	view: string;
	hiddenColumns: string[] | null;
	columnOrder: string[];
	sort: string | null;
	dir: "asc" | "desc" | null;
	version: number | null;
};
export type CustomerListPreferencePatch = Partial<
	Pick<CustomerListPreference, "hiddenColumns" | "columnOrder" | "sort" | "dir">
>;
export class CustomerListPreferenceQueue {
	private pending: CustomerListPreferencePatch[] = [];
	private running = false;
	private committed: CustomerListPreference | null = null;
	constructor(
		private readonly options: {
			read: () => CustomerListPreference | undefined;
			write: (value: CustomerListPreference) => void;
			save: (value: CustomerListPreference) => Promise<CustomerListPreference>;
			failed: () => void;
			allowed: () => boolean;
		},
	) {}
	enqueue(
		change:
			| CustomerListPreferencePatch
			| ((current: CustomerListPreference) => CustomerListPreferencePatch),
	) {
		if (!this.options.allowed()) return false;
		const current = this.options.read();
		if (!current) return false;
		const patch = typeof change === "function" ? change(current) : change;
		if (!this.running) this.committed = current;
		this.pending.push(patch);
		this.options.write({ ...current, ...patch });
		void this.flush();
		return true;
	}
	private async flush() {
		if (this.running || !this.committed) return;
		this.running = true;
		try {
			while (this.pending.length) {
				if (!this.options.allowed()) throw Error("Preference access revoked");
				const patch = this.pending.shift();
				const saved = await this.options.save({ ...this.committed, ...patch });
				this.committed = saved;
				const displayed = { ...saved };
				for (const next of this.pending) Object.assign(displayed, next);
				this.options.write(displayed);
			}
		} catch {
			this.pending = [];
			this.options.failed();
		} finally {
			this.running = false;
			this.committed = null;
		}
	}
}
