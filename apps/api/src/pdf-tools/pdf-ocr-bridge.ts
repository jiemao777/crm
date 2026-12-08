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
