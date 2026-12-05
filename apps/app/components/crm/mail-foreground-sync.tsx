"use client";

import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { useTRPC } from "@/lib/trpc/client";

const STORAGE_KEY = "crm:mail-foreground-sync";
const INTERVAL_MS = 60_000;

export function MailForegroundSync() {
	const trpc = useTRPC();
	const client = useQueryClient();
	const sync = useMutation(
		trpc.mailAccounts.syncForeground.mutationOptions({
			onSuccess: async ({ synced }) => {
				if (!synced.length) return;
				await Promise.all([
					client.invalidateQueries(trpc.google.threads.pathFilter()),
					client.invalidateQueries(trpc.google.mailCounts.pathFilter()),
					client.invalidateQueries(trpc.google.thread.pathFilter()),
				]);
			},
		}),
	);
	const mutateRef = useRef(sync.mutate);
	mutateRef.current = sync.mutate;

	useMountEffect(() => {
		let running = false;

		const run = () => {
			if (running || document.visibilityState !== "visible") return;
			const raw = window.sessionStorage.getItem(STORAGE_KEY);
			const last = raw ? Number(raw) : 0;
			if (Number.isFinite(last) && Date.now() - last < INTERVAL_MS) return;
			running = true;
			window.sessionStorage.setItem(STORAGE_KEY, String(Date.now()));
			mutateRef.current(undefined, {
				onSettled: () => {
					running = false;
				},
			});
		};

		run();
		const onVisible = () => {
			if (document.visibilityState === "visible") run();
		};
		document.addEventListener("visibilitychange", onVisible);
		window.addEventListener("focus", onVisible);
		return () => {
			document.removeEventListener("visibilitychange", onVisible);
			window.removeEventListener("focus", onVisible);
		};
	});

	return null;
}
