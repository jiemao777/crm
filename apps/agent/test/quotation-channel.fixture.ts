import channel from "../agent/channels/crm";

const route = channel.routes?.find(
	(r) => r.path === "/internal/crm/extract-quotation" && r.transport === "http",
);
if (!route || route.transport !== "http")
	throw Error("Missing quotation route");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	fetch(request) {
		if (
			request.method !== "POST" ||
			new URL(request.url).pathname !== route.path
		)
			return new Response(null, { status: 404 });
		return route.handler(request, {} as never);
	},
});
console.log(server.url.origin);
