import type { ObjectBox } from "@crm/db/pdf-tools-contracts";
import { bridge } from "../agent/bridge";

export async function layoutBoxes(
	gray: Uint8Array,
	width: number,
	height: number,
): Promise<ObjectBox[] | null> {
	const agent = bridge();
	if (!agent) return null;
	try {
		const response = await fetch(agent.url("/internal/crm/pdf-layout"), {
			method: "POST",
			redirect: "error",
			signal: AbortSignal.timeout(3000),
			headers: {
				authorization: "Bearer " + agent.secret,
				"content-type": "application/octet-stream",
				"x-layout-width": String(width),
				"x-layout-height": String(height),
			},
			body: Buffer.from(gray),
		});
		if (!response.ok) return null;
		const boxes = await response.json();
		return Array.isArray(boxes) &&
			boxes.length <= 2000 &&
			boxes.every(
				(b) =>
					b &&
					[b.x, b.y, b.width, b.height].every(Number.isFinite) &&
					b.x >= 0 &&
					b.y >= 0 &&
					b.width > 0 &&
					b.height > 0 &&
					b.x + b.width <= width + 0.001 &&
					b.y + b.height <= height + 0.001,
			)
			? boxes
			: null;
	} catch {
		return null;
	}
}
