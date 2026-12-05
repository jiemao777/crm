import { describe, expect, it } from "bun:test";
import { createServer, type Socket } from "node:net";
import nodemailer from "nodemailer";
import {
	assertSubmissionAccepted,
	classifySubmissionError,
} from "../src/zoho/mail-submission";

type Mode = "accepted" | "partial" | "rejected" | "disconnect";

async function submitToLoopback(mode: Mode) {
	const sockets = new Set<Socket>();
	const server = createServer((socket) => {
		sockets.add(socket);
		socket.on("close", () => sockets.delete(socket));
		socket.on("error", () => undefined);
		socket.write("220 fixture.local ESMTP\r\n");
		let buffer = "";
		let data = false;
		socket.on("data", (chunk) => {
			buffer += chunk.toString();
			while (buffer.includes("\r\n")) {
				const end = buffer.indexOf("\r\n");
				const line = buffer.slice(0, end);
				buffer = buffer.slice(end + 2);
				if (data) {
					if (line !== ".") continue;
					data = false;
					if (mode === "disconnect") {
						socket.destroy();
						return;
					}
					socket.write(
						mode === "rejected"
							? "550 submission rejected\r\n"
							: "250 submission accepted\r\n",
					);
				} else if (/^(EHLO|HELO)/.test(line))
					socket.write("250 fixture.local\r\n");
				else if (line.startsWith("MAIL FROM:"))
					socket.write("250 sender ok\r\n");
				else if (line.startsWith("RCPT TO:"))
					socket.write(
						mode === "partial" && line.includes("reject@example.test")
							? "550 recipient rejected\r\n"
							: "250 recipient ok\r\n",
					);
				else if (line === "DATA") {
					data = true;
					socket.write("354 send message\r\n");
				} else if (line === "QUIT") socket.end("221 goodbye\r\n");
				else socket.write("250 ok\r\n");
			}
		});
	});
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", resolve);
	});
	const address = server.address();
	if (!address || typeof address === "string")
		throw new Error("Missing loopback address");
	const transport = nodemailer.createTransport({
		host: "127.0.0.1",
		port: address.port,
		secure: false,
		ignoreTLS: true,
		connectionTimeout: 1000,
		greetingTimeout: 1000,
		socketTimeout: 1000,
	});
	try {
		return await transport.sendMail({
			from: "sender@example.test",
			to: ["accept@example.test", "reject@example.test"],
			subject: "Local protocol fixture",
			text: "Local fixture only",
		});
	} finally {
		transport.close();
		for (const socket of sockets) socket.destroy();
		await new Promise<void>((resolve) => server.close(() => resolve()));
	}
}

describe("installed Nodemailer with loopback SMTP", () => {
	it("reports full server acceptance", async () => {
		const info = await submitToLoopback("accepted");
		expect(info.accepted).toHaveLength(2);
		expect(() => assertSubmissionAccepted(info)).not.toThrow();
	});
	it("resolves sendMail despite a rejected recipient", async () => {
		const info = await submitToLoopback("partial");
		expect(info.accepted).toHaveLength(1);
		expect(info.rejected).toHaveLength(1);
		expect(() => assertSubmissionAccepted(info)).toThrow(
			"only some recipients",
		);
	});
	it("classifies explicit rejection after DATA as not accepted", async () => {
		const error = await submitToLoopback("rejected").then(
			() => null,
			(error) => error,
		);
		expect(error).not.toBeNull();
		expect(classifySubmissionError(error)).toBe("rejected");
	});
	it("does not infer rejection from a disconnect after the final message byte", async () => {
		const error = await submitToLoopback("disconnect").then(
			() => null,
			(error) => error,
		);
		expect(error).not.toBeNull();
		expect(classifySubmissionError(error)).toBe("uncertain");
	});
});
