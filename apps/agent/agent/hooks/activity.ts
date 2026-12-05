import { defineHook } from "eve/hooks";

const SHOW_CONTENT = process.env.NODE_ENV !== "production";
const MAX_IN_FLIGHT = 256;

const inFlight = new Map<string, { name: string; at: number }>();

function truncate(text: string, limit: number): string {
	return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function line(symbol: string, text: string): void {
	console.error(`[agent] ${symbol} ${text}`);
}

function preview(input: unknown): string {
	if (!SHOW_CONTENT || typeof input !== "object" || input === null) return "";

	const parts: string[] = [];

	for (const [key, value] of Object.entries(input)) {
		if (value === null || value === undefined) continue;
		const text = typeof value === "string" ? value : JSON.stringify(value);
		parts.push(`${key}=${truncate(text ?? String(value), 48)}`);
	}

	return truncate(parts.join(" "), 160);
}

function count(tokens: number): string {
	return tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : String(tokens);
}

function textOf(parts: readonly unknown[]): string {
	return parts
		.map((part) =>
			part &&
			typeof part === "object" &&
			"text" in part &&
			typeof part.text === "string"
				? part.text
				: "",
		)
		.join(" ");
}

function failure(error: { code: string; message: string } | undefined): string {
	return error ? ` ${error.code}: ${truncate(error.message, 200)}` : "";
}

export default defineHook({
	events: {
		"session.started"(_event, ctx) {
			const on = ctx.channel.kind ? ` on ${ctx.channel.kind}` : "";
			line("▸", `session ${ctx.session.id}${on}`);
		},

		"delivery.consumed"(event) {
			const text = textOf(event.data.parts);
			if (!text) return;
			line("»", SHOW_CONTENT ? truncate(text, 200) : `${text.length} chars`);
		},

		"call.requested"(event) {
			if (inFlight.size >= MAX_IN_FLIGHT) {
				const oldest = inFlight.keys().next();
				if (!oldest.done) inFlight.delete(oldest.value);
			}

			const name = event.data.capability.name;
			inFlight.set(event.data.callId, { name, at: Date.now() });
			line("→", `${name} ${preview(event.data.input)}`.trimEnd());
		},

		"call.settled"(event) {
			const { callId, error, outcome } = event.data;
			const call = inFlight.get(callId);
			inFlight.delete(callId);

			const name = call?.name ?? callId;
			const took = call
				? ` ${((Date.now() - call.at) / 1000).toFixed(1)}s`
				: "";

			if (outcome === "completed") {
				line("✓", `${name}${took}`);
				return;
			}

			const why = error ? `: ${truncate(error.message, 140)}` : "";
			line("✗", `${name}${took} ${outcome}${why}`);
		},

		"content.completed"(event) {
			if (event.data.phase !== "reply" || event.data.kind !== "text") return;
			const reply =
				typeof event.data.value === "string" ? event.data.value : "";
			line(
				"◂",
				SHOW_CONTENT ? truncate(reply, 300) : `replied ${reply.length} chars`,
			);
		},

		"model.settled"(event) {
			line(
				event.data.outcome === "completed" ? "·" : "⨯",
				`model ${event.data.outcome} ${event.data.finishReason ?? ""}${failure(event.data.error)}`.trimEnd(),
			);
		},

		"usage.recorded"(event) {
			const usage = event.data.usage;
			const spend = [
				`in ${count(usage.inputTokens)}`,
				`out ${count(usage.outputTokens)}`,
				usage.cacheReadTokens ? `cached ${count(usage.cacheReadTokens)}` : null,
				usage.costUsd === undefined ? null : `$${usage.costUsd.toFixed(4)}`,
			]
				.filter(Boolean)
				.join(" ");
			line("·", `${event.data.kind} ${spend}`);
		},

		"turn.settled"(event) {
			if (event.data.outcome === "completed") return;
			line("⨯", `turn ${event.data.outcome}${failure(event.data.error)}`);
		},

		"session.ended"(event) {
			if (event.data.outcome === "completed") return;
			line("⨯", `session ${event.data.outcome}${failure(event.data.error)}`);
		},
	},
});
