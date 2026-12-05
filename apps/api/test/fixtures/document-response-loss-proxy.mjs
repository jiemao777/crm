import http from "node:http";

const upstream = new URL(process.argv[2]);
if (upstream.hostname !== "127.0.0.1" || upstream.protocol !== "http:")
	throw Error("Local owned upstream required");
const server = http.createServer((request, response) => {
	const forwarded = http.request(
		{
			hostname: upstream.hostname,
			port: upstream.port,
			path: request.url,
			method: request.method,
			headers: request.headers,
		},
		(received) => {
			if (
				request.method === "POST" &&
				request.url.startsWith("/api/customer-documents/") &&
				received.statusCode === 201
			) {
				received.resume();
				received.once("end", () => {
					response.socket?.destroy();
					process.stdout.write("lost\n");
				});
			} else {
				response.writeHead(received.statusCode ?? 502, received.headers);
				received.pipe(response);
			}
		},
	);
	forwarded.once("error", () => response.destroy());
	request.pipe(forwarded);
});
server.listen(0, "127.0.0.1", () =>
	process.stdout.write(`ready:${server.address().port}\n`),
);
