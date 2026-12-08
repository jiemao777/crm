import { describe, expect, test } from "bun:test";
import { PDFDocument } from "pdf-lib";
import { Phase3EngineError } from "../src/pdf-tools/engine/phase3";
import {
	Phase3EngineAdapter,
	toEnginePage,
} from "../src/pdf-tools/phase3-engine.adapter";
import { PdfPhase3EngineError } from "../src/pdf-tools/phase3-engine.port";

async function makePdf(pages = 2) {
	const document = await PDFDocument.create();
	for (let index = 0; index < pages; index++) document.addPage([144, 100]);
	return Uint8Array.from(await document.save());
}

const docx = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);

describe("phase 3 engine adapter capabilities", () => {
	test("reports every capability without throwing when probes fail", async () => {
		const adapter = new Phase3EngineAdapter({
			exportImagesAvailable: async () => {
				throw new Error("renderer missing");
			},
			qpdfAvailable: async () => {
				throw new Error("qpdf missing");
			},
			officeConverterAvailable: async () => {
				throw new Error("soffice missing");
			},
			pdfToDocxAvailable: async () => {
				throw new Error("python missing");
			},
		});
		await expect(adapter.capabilities()).resolves.toEqual({
			exportImages: false,
			compress: true,
			encrypt: false,
			decrypt: false,
			officeToPdf: false,
			pdfToDocx: false,
		});
	});

	test("aggregates the external probes and keeps local compression available", async () => {
		let qpdfProbes = 0;
		const adapter = new Phase3EngineAdapter({
			exportImagesAvailable: async () => true,
			qpdfAvailable: async () => {
				qpdfProbes += 1;
				return true;
			},
			officeConverterAvailable: async () => false,
			pdfToDocxAvailable: async () => true,
		});
		await expect(adapter.capabilities()).resolves.toEqual({
			exportImages: true,
			compress: true,
			encrypt: true,
			decrypt: true,
			officeToPdf: false,
			pdfToDocx: true,
		});
		expect(qpdfProbes).toBe(1);
	});
});

describe("phase 3 engine adapter page mapping", () => {
	test("converts 0-based inclusive API pages to 1-based inclusive engine pages", async () => {
		const calls: { startPage?: number; endPage?: number }[] = [];
		const adapter = new Phase3EngineAdapter({
			pdfToDocxAvailable: async () => true,
			convertPdfToDocx: async (_bytes, options) => {
				calls.push(options ?? {});
				return docx;
			},
		});
		const bytes = await makePdf(3);
		const result = await adapter.pdfToDocx({
			bytes,
			filename: "报告.pdf",
			startPage: 0,
			endPage: 1,
		});
		expect(calls).toEqual([{ startPage: 1, endPage: 2 }]);
		expect(result.pageCount).toBe(2);

		await adapter.pdfToDocx({
			bytes,
			filename: "报告.pdf",
			startPage: 2,
			endPage: 2,
		});
		expect(calls[1]).toEqual({ startPage: 3, endPage: 3 });
	});

	test("keeps missing bounds undefined and derives the full page count", async () => {
		const calls: { startPage?: number; endPage?: number }[] = [];
		const adapter = new Phase3EngineAdapter({
			pdfToDocxAvailable: async () => true,
			convertPdfToDocx: async (_bytes, options) => {
				calls.push(options ?? {});
				return docx;
			},
		});
		const bytes = await makePdf(2);
		const result = await adapter.pdfToDocx({ bytes, filename: "报告.pdf" });
		expect(calls).toEqual([{ startPage: undefined, endPage: undefined }]);
		expect(result.pageCount).toBe(2);

		await adapter.pdfToDocx({
			bytes,
			filename: "报告.pdf",
			startPage: 1,
		});
		expect(calls[1]).toEqual({ startPage: 2, endPage: undefined });
	});

	test("maps raw page offsets directly", () => {
		expect(toEnginePage(undefined)).toBeUndefined();
		expect(toEnginePage(0)).toBe(1);
		expect(toEnginePage(7)).toBe(8);
	});
});

describe("phase 3 engine adapter error mapping", () => {
	test("maps page range failures from the Word engine", async () => {
		const adapter = new Phase3EngineAdapter({
			pdfToDocxAvailable: async () => true,
			convertPdfToDocx: async () => {
				throw new Phase3EngineError("INVALID_OPTIONS", "起始页码超出范围");
			},
		});
		await expect(
			adapter.pdfToDocx({
				bytes: await makePdf(2),
				filename: "报告.pdf",
				startPage: 0,
			}),
		).rejects.toMatchObject({
			name: "PdfPhase3EngineError",
			code: "PAGE_RANGE_INVALID",
		});
	});

	test("maps wrong passwords and timeouts to the shared contract codes", async () => {
		const adapter = new Phase3EngineAdapter({
			decryptPdf: async () => {
				throw new Phase3EngineError("PDF_WRONG_PASSWORD", "PDF 密码错误");
			},
			encryptPdf: async () => {
				throw new Phase3EngineError("QPDF_TIMEOUT", "qpdf 处理超时");
			},
		});
		const failure = adapter.decrypt({
			bytes: Uint8Array.from([0x25, 0x50, 0x44, 0x46]),
		});
		await expect(failure).rejects.toBeInstanceOf(PdfPhase3EngineError);
		await expect(failure).rejects.toMatchObject({
			code: "PDF_WRONG_PASSWORD",
		});
		await expect(
			adapter.encrypt({
				bytes: Uint8Array.from([0x25, 0x50, 0x44, 0x46]),
				ownerPassword: "owner",
				allowPrint: true,
				allowCopy: true,
				allowModify: true,
			}),
		).rejects.toMatchObject({ code: "CONVERT_TIMEOUT" });
	});

	test("maps unavailable engines and unsupported Office files", async () => {
		const unavailable = new Phase3EngineAdapter({
			officeConverterAvailable: async () => false,
			convertOfficeToPdf: async () => {
				throw new Phase3EngineError("OFFICE_CONVERTER_UNAVAILABLE");
			},
		});
		await expect(
			unavailable.officeToPdf({
				bytes: Uint8Array.from([0x50, 0x4b, 0x03, 0x04]),
				filename: "报价.docx",
			}),
		).rejects.toMatchObject({ code: "CONVERT_UNAVAILABLE" });

		const unsupported = new Phase3EngineAdapter({
			convertOfficeToPdf: async () => {
				throw new Phase3EngineError("UNSUPPORTED_OFFICE_FORMAT");
			},
		});
		await expect(
			unsupported.officeToPdf({
				bytes: Uint8Array.from([0x50, 0x4b, 0x03, 0x04]),
				filename: "报价.txt",
			}),
		).rejects.toMatchObject({ code: "OFFICE_UNSUPPORTED_TYPE" });
	});

	test("falls back to CONVERT_FAILED for unknown engine failures", async () => {
		const adapter = new Phase3EngineAdapter({
			compressPdf: async () => {
				throw new Error("boom");
			},
		});
		await expect(
			adapter.compress({
				bytes: Uint8Array.from([0x25, 0x50, 0x44, 0x46]),
				level: "medium",
			}),
		).rejects.toMatchObject({ code: "CONVERT_FAILED" });
	});

	test("recognizes converter timeouts reported through engine messages", async () => {
		const adapter = new Phase3EngineAdapter({
			convertOfficeToPdf: async () => {
				throw new Phase3EngineError(
					"OFFICE_CONVERSION_FAILED",
					"Office 转换超时",
				);
			},
		});
		await expect(
			adapter.officeToPdf({
				bytes: Uint8Array.from([0x50, 0x4b, 0x03, 0x04]),
				filename: "报价.docx",
			}),
		).rejects.toMatchObject({ code: "CONVERT_TIMEOUT" });
	});
});
