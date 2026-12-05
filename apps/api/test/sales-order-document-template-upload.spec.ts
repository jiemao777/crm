import { expect, test } from "bun:test";
import { Readable } from "node:stream";
import type { Request } from "express";
import { receiveSalesOrderDocumentTemplate } from "../src/deals/sales-order-document-template-upload";

test("template uploads keep UTF-8 file names", async () => {
	const boundary = "template-fixture";
	const body = [
		`--${boundary}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n{"name":"形式发票"}\r\n`,
		`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="形式发票模板.xlsx"\r\nContent-Type: application/octet-stream\r\n\r\ncontent\r\n`,
		`--${boundary}--\r\n`,
	].join("");
	const request = Object.assign(Readable.from([Buffer.from(body, "utf8")]), {
		headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
		aborted: false,
	}) as unknown as Request;
	const upload = await receiveSalesOrderDocumentTemplate(request);
	expect(upload.filename).toBe("形式发票模板.xlsx");
	expect(upload.metadata).toEqual({ name: "形式发票" });
	expect(upload.content.toString()).toBe("content");
});
