import type { ClientSessionState, SessionStreamEvent } from "eve/client";
import { Client } from "eve/client";
import {
	activeTurn,
	emptySessionView,
	foldEvents,
	session as sessionOf,
	waiting,
} from "eve/events";
import { convertLegacyEvents } from "eve/internal/legacy-events";

const ABANDONED_AFTER_MS = 90_000;

export type ThreadEvent = SessionStreamEvent;

export type Thread =
	| {
			status: "new";
	  }
	| {
			status: "ready" | "working" | "ended";
			session: ClientSessionState;
			events: readonly ThreadEvent[];
	  }
	| {
			status: "offline";
			events: readonly ThreadEvent[];
	  };

export async function loadThread(
	sessionId: string,
	headers: Record<string, string>,
	archive: readonly ThreadEvent[] = [],
	signal?: AbortSignal,
): Promise<Thread> {
	try {
		if (!(await agentAvailable(signal))) {
			return { status: "offline", events: archive };
		}
		const handle = new Client({ headers, baseUrl: "" }).sessions.attach(
			sessionId,
			{ streamIndex: 0 },
		);
		const events: ThreadEvent[] = [];
		for await (const event of handle.stream({
			follow: false,
			reconnect: false,
			signal,
		})) {
			events.push(event);
		}
		return {
			status: classify(events),
			session: handle.state,
			events,
		};
	} catch {
		return { status: "offline", events: archive };
	}
}

export function archivedEvents(rows: readonly unknown[]): ThreadEvent[] {
	if (rows.length === 0) return [];
	if (rows.every(hasPosition)) return rows as ThreadEvent[];
	try {
		return convertLegacyEvents(rows);
	} catch {
		return [];
	}
}

function hasPosition(row: unknown): boolean {
	return Boolean(
		row &&
			typeof row === "object" &&
			"meta" in row &&
			row.meta &&
			typeof row.meta === "object" &&
			"position" in row.meta,
	);
}

export async function agentAvailable(signal?: AbortSignal): Promise<boolean> {
	const response = await fetch("/api/agent/health", {
		cache: "no-store",
		signal,
	});
	if (!response.ok) throw new Error("Agent availability could not be checked.");
	const data: unknown = await response.json();
	if (
		!data ||
		typeof data !== "object" ||
		!("available" in data) ||
		typeof data.available !== "boolean"
	) {
		throw new Error("Invalid Agent availability response.");
	}
	return data.available;
}

export function classify(
	events: readonly ThreadEvent[],
	now: number = Date.now(),
): "ready" | "working" | "ended" {
	const view = foldEvents(emptySessionView(), events);
	if (sessionOf(view).status === "ended") return "ended";

	const turn = activeTurn(view);
	if (!turn) return "ready";
	if (waiting(view, turn.turnId)?.on === "interaction") return "ready";

	const last = events.at(-1);
	const at = last ? Date.parse(last.meta.at) : Number.NaN;

	return Number.isNaN(at) || now - at < ABANDONED_AFTER_MS
		? "working"
		: "ended";
}

export function eventsOf(thread: Thread | undefined): readonly ThreadEvent[] {
	return thread && "events" in thread ? thread.events : [];
}

export type ComposerState = {
	locked: boolean;
	ended: boolean;
};

export function composerState(
	thread: Thread | undefined,
	busy: boolean,
): ComposerState {
	const ended = thread?.status === "ended";

	return {
		ended,
		locked: busy || ended || thread?.status === "working",
	};
}
