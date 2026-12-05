export type MailPushSubscriptionPayload = {
	endpoint: string;
	p256dh: string;
	auth: string;
	slug: string;
};

export function urlBase64ToUint8Array(value: string) {
	const padding = "=".repeat((4 - (value.length % 4)) % 4);
	const normalized = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
	const binary = atob(normalized);
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index += 1)
		bytes[index] = binary.charCodeAt(index);
	return bytes;
}

export function createMailPushRegistration(options: {
	slug: string;
	publicKey: () => Promise<string | null>;
	save: (input: MailPushSubscriptionPayload) => Promise<unknown>;
	forget: (endpoint: string) => Promise<unknown>;
}) {
	const listeners = new Set<() => void>();
	let started = false;
	let stopped = false;
	let running = false;
	let delivered: string | null = null;

	async function register() {
		if (stopped || running) return;
		if (typeof navigator === "undefined") return;
		if (!("serviceWorker" in navigator)) return;
		if (typeof Notification === "undefined") return;
		running = true;
		try {
			const registration = await navigator.serviceWorker.register("/sw.js", {
				scope: "/",
			});
			const existing = await registration.pushManager.getSubscription();
			if (Notification.permission !== "granted") {
				if (!existing) return;
				const stale = existing.toJSON();
				if (stale.endpoint) await options.forget(stale.endpoint);
				await existing.unsubscribe();
				delivered = null;
				return;
			}
			const key = await options.publicKey();
			if (!key) return;
			const subscription =
				existing ??
				(await registration.pushManager.subscribe({
					userVisibleOnly: true,
					applicationServerKey: urlBase64ToUint8Array(key),
				}));
			const json = subscription.toJSON();
			if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return;
			const fingerprint = `${json.endpoint}:${options.slug}`;
			if (fingerprint === delivered) return;
			await options.save({
				endpoint: json.endpoint,
				p256dh: json.keys.p256dh,
				auth: json.keys.auth,
				slug: options.slug,
			});
			delivered = fingerprint;
		} catch {
			return;
		} finally {
			running = false;
		}
	}

	function wake() {
		void register();
	}

	return {
		getSnapshot: () => 0,
		getServerSnapshot: () => 0,
		subscribe(listener: () => void) {
			listeners.add(listener);
			if (!started) {
				started = true;
				void register();
				if (typeof window !== "undefined") {
					window.addEventListener("focus", wake);
					document.addEventListener("visibilitychange", wake);
				}
			}
			return () => {
				listeners.delete(listener);
				if (listeners.size) return;
				stopped = true;
				if (typeof window !== "undefined") {
					window.removeEventListener("focus", wake);
					document.removeEventListener("visibilitychange", wake);
				}
			};
		},
	};
}
