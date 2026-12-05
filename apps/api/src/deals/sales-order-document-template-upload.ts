import { BadRequestException } from "@nestjs/common";
import busboy from "busboy";
import type { Request } from "express";

export function receiveSalesOrderDocumentTemplate(request: Request) {
	return new Promise<{ content: Buffer; filename: string; metadata: unknown }>(
		(resolve, reject) => {
			let parser: ReturnType<typeof busboy>;
			try {
				parser = busboy({
					headers: request.headers,
					defParamCharset: "utf8",
					limits: {
						fileSize: 10 * 1024 * 1024,
						files: 1,
						fields: 1,
						fieldSize: 65536,
						parts: 3,
					},
				});
			} catch {
				reject(new BadRequestException("需要有效的模板文件上传"));
				return;
			}
			let metadata: unknown;
			let filename: string | undefined;
			let content: Buffer | undefined;
			let done = false;
			const cleanup = () => {
				request.off("aborted", abort);
				request.off("error", fail);
			};
			const fail = () => {
				if (done) return;
				done = true;
				cleanup();
				request.unpipe(parser);
				parser.destroy();
				reject(new BadRequestException("模板上传未完成或超过10MB限制"));
			};
			const abort = () => fail();
			request.once("aborted", abort);
			request.once("error", fail);
			parser.on("error", fail);
			parser.on("filesLimit", fail);
			parser.on("fieldsLimit", fail);
			parser.on("partsLimit", fail);
			parser.on("field", (name, value, info) => {
				if (
					name !== "metadata" ||
					metadata !== undefined ||
					info.valueTruncated ||
					info.nameTruncated
				) {
					fail();
					return;
				}
				try {
					metadata = JSON.parse(value);
				} catch {
					fail();
				}
			});
			parser.on("file", (name, stream, info) => {
				if (name !== "file" || filename !== undefined) {
					stream.resume();
					fail();
					return;
				}
				filename = info.filename;
				const chunks: Buffer[] = [];
				let size = 0;
				stream.on("data", (chunk: Buffer) => {
					size += chunk.length;
					if (size > 10 * 1024 * 1024) fail();
					else if (!done) chunks.push(chunk);
				});
				stream.once("limit", fail);
				stream.once("error", fail);
				stream.once("end", () => {
					if (!done) content = Buffer.concat(chunks);
				});
			});
			parser.once("close", () => {
				if (done) return;
				if (!filename || !content?.length || metadata === undefined) {
					fail();
					return;
				}
				done = true;
				cleanup();
				resolve({ content, filename, metadata });
			});
			if (request.aborted) fail();
			else request.pipe(parser);
		},
	);
}
