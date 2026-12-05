const FALLBACK_ICON = "/web-app-manifest-192x192.png";
const SIZE = 192;

self.addEventListener("install", () => {
	self.skipWaiting();
});

self.addEventListener("activate", (event) => {
	event.waitUntil(self.clients.claim());
});

function roundedRect(context, x, y, width, height, radius) {
	context.beginPath();
	context.moveTo(x + radius, y);
	context.lineTo(x + width - radius, y);
	context.quadraticCurveTo(x + width, y, x + width, y + radius);
	context.lineTo(x + width, y + height - radius);
	context.quadraticCurveTo(
		x + width,
		y + height,
		x + width - radius,
		y + height,
	);
	context.lineTo(x + radius, y + height);
	context.quadraticCurveTo(x, y + height, x, y + height - radius);
	context.lineTo(x, y + radius);
	context.quadraticCurveTo(x, y, x + radius, y);
	context.closePath();
}

function base64(bytes) {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}

function badgeLabel(count) {
	return count > 99 ? "99+" : String(count);
}

async function notificationIcon(unread) {
	const count = Number.isFinite(unread) ? Math.max(0, Math.floor(unread)) : 0;
	if (!count) return FALLBACK_ICON;
	if (typeof OffscreenCanvas === "undefined") return FALLBACK_ICON;
	try {
		const canvas = new OffscreenCanvas(SIZE, SIZE);
		const context = canvas.getContext("2d");
		if (!context) return FALLBACK_ICON;
		context.fillStyle = "#ffffff";
		roundedRect(context, 0, 0, SIZE, SIZE, 44);
		context.fill();
		context.strokeStyle = "#1a73e8";
		context.lineWidth = 11;
		context.lineJoin = "round";
		context.lineCap = "round";
		roundedRect(context, 34, 58, 124, 82, 14);
		context.stroke();
		context.beginPath();
		context.moveTo(44, 70);
		context.lineTo(96, 106);
		context.lineTo(148, 70);
		context.stroke();
		context.beginPath();
		context.arc(144, 48, 44, 0, Math.PI * 2);
		context.fillStyle = "#ffffff";
		context.fill();
		context.beginPath();
		context.arc(144, 48, 37, 0, Math.PI * 2);
		context.fillStyle = "#ef4444";
		context.fill();
		const label = badgeLabel(count);
		context.fillStyle = "#ffffff";
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.font = `600 ${label.length > 2 ? 28 : label.length > 1 ? 40 : 46}px "Segoe UI", -apple-system, Roboto, sans-serif`;
		context.fillText(label, 144, 49);
		const blob = await canvas.convertToBlob({ type: "image/png" });
		const bytes = new Uint8Array(await blob.arrayBuffer());
		return `data:image/png;base64,${base64(bytes)}`;
	} catch {
		return FALLBACK_ICON;
	}
}

self.addEventListener("push", (event) => {
	let payload = {};
	try {
		payload = event.data ? event.data.json() : {};
	} catch {
		payload = {};
	}
	event.waitUntil(
		(async () => {
			const target = new URL(
				typeof payload.url === "string" ? payload.url : "/",
				self.location.origin,
			);
			const section = target.pathname.split("/")[1] || "";
			const windows = await self.clients.matchAll({
				type: "window",
				includeUncontrolled: true,
			});
			if (
				windows.some((client) => {
					const path = new URL(client.url).pathname;
					return section && path.startsWith(`/${section}/`);
				})
			)
				return;
			const icon = await notificationIcon(payload.unread);
			await self.registration.showNotification(
				typeof payload.title === "string" && payload.title
					? payload.title
					: "新邮件",
				{
					body: typeof payload.body === "string" ? payload.body : "",
					tag: typeof payload.tag === "string" ? payload.tag : undefined,
					icon,
					badge: icon,
					data: { url: target.href },
				},
			);
		})(),
	);
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const data = event.notification.data || {};
	const target = new URL(
		typeof data.url === "string" ? data.url : "/",
		self.location.origin,
	);
	const section = target.pathname.split("/")[1] || "";
	event.waitUntil(
		(async () => {
			const windows = await self.clients.matchAll({
				type: "window",
				includeUncontrolled: true,
			});
			const open = windows.find(
				(client) => client.url.split("?")[0] === target.href.split("?")[0],
			);
			if (open) {
				await open.focus();
				return;
			}
			const sameApp = windows.find((client) => {
				const path = new URL(client.url).pathname;
				return section && path.startsWith(`/${section}/`);
			});
			if (sameApp && "navigate" in sameApp) {
				const navigated = await sameApp.navigate(target.href);
				if (navigated) {
					await navigated.focus();
					return;
				}
			}
			await self.clients.openWindow(target.href);
		})(),
	);
});
