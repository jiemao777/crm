export async function probeAgent(
	host: string,
	token: string,
	signal?: AbortSignal,
): Promise<boolean> {
	try {
		const response = await fetch(`${host}/eve/v1/health`, {
			headers: { authorization: `Bearer ${token}` },
			cache: "no-store",
			redirect: "error",
			signal: signal
				? AbortSignal.any([signal, AbortSignal.timeout(2000)])
				: AbortSignal.timeout(2000),
		});
		if (!response.ok) return false;
		const health: unknown = await response.json();
		return Boolean(
			health &&
				typeof health === "object" &&
				"ok" in health &&
				health.ok === true &&
				"status" in health &&
				health.status === "ready" &&
				"workflowId" in health &&
				typeof health.workflowId === "string",
		);
	} catch {
		return false;
	}
}
