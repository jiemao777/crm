import { connect } from "node:net";

export function disconnectDuringDownload(
	port: number,
	path: string,
): Promise<void> {
	return new Promise((resolve, reject) => {
		const socket = connect(port, "127.0.0.1", () => {
			socket.write(
				`GET ${path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`,
			);
		});
		let header = Buffer.alloc(0);
		socket.setTimeout(10000, () =>
			socket.destroy(new Error("Download did not start")),
		);
		socket.once("error", reject);
		socket.on("data", (chunk: Buffer) => {
			header = Buffer.concat([header, chunk]);
			const end = header.indexOf("\r\n\r\n");
			if (end < 0 || header.length === end + 4) return;
			if (!header.toString("ascii", 0, end).startsWith("HTTP/1.1 200 ")) {
				socket.destroy(new Error("Expected a successful HTTP download"));
				return;
			}
			socket.destroy();
			resolve();
		});
		socket.once("end", () =>
			reject(new Error("Download ended before the client disconnected")),
		);
	});
}
