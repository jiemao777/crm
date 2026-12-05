import type { ScheduleDesktopCheckpoint } from "./schedule-desktop-observer";

export function createScheduleDesktopCheckpoint(
	key: string,
	storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem">,
) {
	return {
		load(): ScheduleDesktopCheckpoint | null {
			try {
				const raw = storage().getItem(key);
				if (!raw) return null;
				const value: unknown = JSON.parse(raw);
				if (!value || typeof value !== "object") return null;
				const candidate = value as Record<string, unknown>;
				if (
					typeof candidate.startedAt !== "string" ||
					!Number.isFinite(Date.parse(candidate.startedAt)) ||
					new Date(candidate.startedAt).toISOString() !== candidate.startedAt ||
					(candidate.preferenceVersion !== null &&
						(typeof candidate.preferenceVersion !== "number" ||
							!Number.isSafeInteger(candidate.preferenceVersion) ||
							candidate.preferenceVersion < 1))
				)
					return null;
				return {
					startedAt: candidate.startedAt,
					preferenceVersion: candidate.preferenceVersion,
				};
			} catch {
				return null;
			}
		},
		save(value: ScheduleDesktopCheckpoint | null) {
			try {
				if (value) storage().setItem(key, JSON.stringify(value));
				else storage().removeItem(key);
			} catch {}
		},
	};
}
