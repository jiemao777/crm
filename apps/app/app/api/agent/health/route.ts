import {
	AGENT_URL,
	bridgeConfigured,
	mintBridgeToken,
} from "@/lib/agent-bridge";
import { probeAgent } from "@/lib/agent-health";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
	const session = await getSession();
	if (!session) {
		return Response.json({ error: "Not signed in." }, { status: 401 });
	}
	const available = bridgeConfigured()
		? await probeAgent(
				AGENT_URL,
				await mintBridgeToken(session.user),
				request.signal,
			)
		: false;
	return Response.json(
		{ available },
		{ headers: { "cache-control": "no-store" } },
	);
}
