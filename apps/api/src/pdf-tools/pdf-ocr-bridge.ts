import { bridge } from "../agent/bridge";

export async function ocrAgentAvailable() {
	const agent = bridge();
	if (!agent) return false;
	try {
		const response = await fetch(agent.url("/internal/crm/pdf-ocr-status"), {
			headers: { authorization: "Bearer " + agent.secret },
			redirect: "error",
			signal: AbortSignal.timeout(2500),
		});
		return response.ok && (await response.json()).available === true;
	} catch {
		return false;
	}
}

export async function recognizeScanLine(crop: {
	gray: Buffer;
	width: number;
	height: number;
}) {
	const agent = bridge();
	if (!agent) return null;
	const response = await fetch(agent.url("/internal/crm/pdf-recognize-line"), {
		method: "POST",
		redirect: "error",
		signal: AbortSignal.timeout(6500),
		headers: {
			authorization: "Bearer " + agent.secret,
			"content-type": "application/octet-stream",
			"x-line-width": String(crop.width),
			"x-line-height": String(crop.height),
		},
		body: new Uint8Array(crop.gray),
	});
	if (!response.ok) return null;
	const result = await response.json();
	return typeof result.text === "string" && result.text.trim()
		? result.text.slice(0, 1000)
		: null;
}
export async function dispatchOcr() {
	const agent = bridge();
	if (!agent) return;
	await fetch(agent.url("/internal/crm/pdf-ocr-dispatch"), {
		method: "POST",
		headers: { authorization: "Bearer " + agent.secret },
		redirect: "error",
		signal: AbortSignal.timeout(2500),
	});
}
