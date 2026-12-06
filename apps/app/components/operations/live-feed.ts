"use client";
import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import { useRef, useState } from "react";
import type { EventPage, OperationsEvent } from "@/lib/operations/model";

export async function readOperations<T>(
	params: URLSearchParams,
	signal: AbortSignal,
): Promise<T> {
	const response = await fetch(`/api/pangoo-operations?${params}`, {
		signal,
		cache: "no-store",
	});
	if (!response.ok) throw new Error(String(response.status));
	return response.json();
}
export function useLiveFeed(enabled: boolean, onChange: () => void) {
	const [recent, setRecent] = useState<OperationsEvent[]>([]);
	const [newArrival, setNewArrival] = useState("");
	const [active, setActive] = useState<OperationsEvent | null>(null);
	const [status, setStatus] = useState<
		"connecting" | "online" | "retrying" | "denied"
	>("connecting");
	const current = useRef({ enabled, onChange });
	current.current = { enabled, onChange };
	const pending = useRef<OperationsEvent[]>([]);
	useMountEffect(() => {
		const abort = new AbortController();
		let timer: ReturnType<typeof setTimeout>,
			display: ReturnType<typeof setTimeout> | undefined;
		let boundary = "",
			initial = "",
			busy = false,
			stopped = false;
		const seen = new Map<string, string>();
		function show() {
			display = undefined;
			if (!current.current.enabled || document.hidden) {
				pending.current = [];
				return;
			}
			const event = pending.current.shift();
			if (!event) return;
			setActive(event);
			display = setTimeout(show, 1450);
		}
		async function poll() {
			if (busy || document.hidden || stopped) return;
			busy = true;
			clearTimeout(timer);
			try {
				const start = boundary
					? new Date(
							Math.max(Date.parse(initial) + 1, Date.parse(boundary) - 60000),
						).toISOString()
					: null;
				const params = new URLSearchParams({ mode: "events" });
				if (start) params.set("since", start);
				let page: EventPage;
				const added: OperationsEvent[] = [];
				do {
					page = await readOperations<EventPage>(params, abort.signal);
					for (const event of page.events) {
						if (!seen.has(event.id)) added.push(event);
					}
					if (page.more) {
						const last = page.events[page.events.length - 1];
						if (!last) throw new Error("Missing inquiry event cursor");
						params.set("until", page.until);
						params.set("afterAt", last.observedAt);
						params.set("afterId", last.id);
					}
				} while (page.more && !abort.signal.aborted);
				if (abort.signal.aborted) return;
				if (!boundary) initial = page.until;
				for (const event of added) seen.set(event.id, event.observedAt);
				const prune = Date.parse(page.until) - 120000;
				for (const [id, at] of seen)
					if (Date.parse(at) < prune) seen.delete(id);
				if (added.length) {
					setRecent((previous) =>
						[
							...added,
							...previous.filter((e) => !added.some((v) => v.id === e.id)),
						]
							.sort(
								(a, b) =>
									b.observedAt.localeCompare(a.observedAt) ||
									b.id.localeCompare(a.id),
							)
							.slice(0, 4),
					);
					if (boundary) {
						const arrivals = added.filter((event) => event.kind === "arrival");
						const newest = arrivals[arrivals.length - 1];
						if (newest) setNewArrival(newest.messageId);
						current.current.onChange();
						if (current.current.enabled && !document.hidden) {
							pending.current.push(...added);
							if (!display) show();
						}
					}
				}
				boundary = page.until;
				setStatus("online");
			} catch (error) {
				if (!abort.signal.aborted) {
					if (
						error instanceof Error &&
						["401", "403"].includes(error.message)
					) {
						setStatus("denied");
						pending.current = [];
						setActive(null);
						setRecent([]);
						stopped = true;
					} else setStatus("retrying");
				}
			} finally {
				busy = false;
				if (!abort.signal.aborted && !stopped && !document.hidden)
					timer = setTimeout(poll, 5000);
			}
		}
		function visibility() {
			clearTimeout(timer);
			if (document.hidden) {
				pending.current = [];
				clearTimeout(display);
				display = undefined;
				setActive(null);
			} else void poll();
		}
		document.addEventListener("visibilitychange", visibility);
		void poll();
		return () => {
			abort.abort();
			clearTimeout(timer);
			clearTimeout(display);
			pending.current = [];
			document.removeEventListener("visibilitychange", visibility);
		};
	});
	return {
		recent,
		newArrival,
		active,
		status,
		clearMotion: () => {
			pending.current = [];
			setActive(null);
		},
	};
}
