import { afterEach, describe, expect, test } from "bun:test";
import { randomFillSync } from "node:crypto";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import JSZip from "jszip";
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, rgb } from "pdf-lib";
import { PNG } from "pngjs";
import {
	compressPdf,
	convertOfficeToPdf,
	convertPdfToDocx,
	decryptPdf,
	type ExportPdfToImagesOptions,
	encryptPdf,
	exportImagesAvailable,
	exportPdfToImages,
	officeConverterAvailable,
	Phase3EngineError,
	pdfToDocxAvailable,
	qpdfAvailable,
} from "../src/pdf-tools/engine/phase3";

const ENV_KEYS = [
	"PDF_QPDF_PATH",
	"PDF_OFFICE_CONVERTER_PATH",
	"ORDER_DOCUMENT_PDF_CONVERTER_PATH",
	"PDF_DOCX_CONVERTER_PYTHON_PATH",
] as const;
const initial = new Map(
	ENV_KEYS.map((key) => [key, process.env[key]] as const),
);

afterEach(() => {
	for (const key of ENV_KEYS) {
		const value = initial.get(key);
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
});

async function makePdf(pages = 2) {
	const doc = await PDFDocument.create();
	for (let i = 0; i < pages; i++) {
		const page = doc.addPage([144, 100]);
		page.drawRectangle({
			x: 0,
			y: 0,
			width: 144,
			height: 100,
			color: i % 2 ? rgb(0.1, 0.3, 0.9) : rgb(0.9, 0.2, 0.1),
		});
	}
	return doc.save();
}

async function makeImagePdf() {
	const canvas = createCanvas(1200, 900);
	try {
		const context = canvas.getContext("2d");
		for (let y = 0; y < 900; y += 6)
			for (let x = 0; x < 1200; x += 6) {
				context.fillStyle = `rgb(${(x * 7 + y * 13) % 256},${(x * 17 + y * 3) % 256},${(x * 11 + y * 19) % 256})`;
				context.fillRect(x, y, 6, 6);
			}
		const jpeg = Uint8Array.from(await canvas.encode("jpeg", 95));
		const doc = await PDFDocument.create();
		const image = await doc.embedJpg(jpeg);
		doc.addPage([300, 200]).drawImage(image, {
			x: 0,
			y: 0,
			width: 300,
			height: 200,
		});
		return doc.save();
	} finally {
		canvas.width = 1;
		canvas.height = 1;
	}
}

async function tempDir() {
	return mkdtemp(join(tmpdir(), "crm-phase3-test-"));
}

async function shell(directory: string, name: string, content: string) {
	const path = join(directory, name);
	await writeFile(path, content, { mode: 0o755 });
	await chmod(path, 0o755);
	return path;
}

async function readArgs(directory: string) {
	return (await readFile(join(directory, "args.txt"), "utf8"))
		.split(/\r?\n/)
		.filter(Boolean);
}

test("image export returns a single PNG or JPEG and a numbered ZIP for multiple pages", async () => {
	expect(await exportImagesAvailable()).toBe(true);
	const pdf = await makePdf(2);
	const png = await exportPdfToImages(pdf, {
		format: "png",
		dpi: 144,
		pages: [0],
	});
	expect(png).toMatchObject({
		contentType: "image/png",
		extension: "png",
		pageCount: 1,
	});
	const image = await loadImage(Buffer.from(png.bytes));
	expect([image.width, image.height]).toEqual([288, 200]);
	expect([...png.bytes.subarray(0, 8)]).toEqual([
		0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
	]);
	const jpeg = await exportPdfToImages(pdf, {
		format: "jpeg",
		dpi: 72,
		quality: 0.6,
		pages: [1],
	});
	expect(jpeg).toMatchObject({
		contentType: "image/jpeg",
		extension: "jpg",
		pageCount: 1,
	});
	expect([...jpeg.bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
	const archive = await exportPdfToImages(pdf, { format: "png", dpi: 72 });
	expect(archive).toMatchObject({
		contentType: "application/zip",
		extension: "zip",
		pageCount: 2,
	});
	const zip = await JSZip.loadAsync(archive.bytes);
	expect(Object.keys(zip.files)).toEqual(["page-001.png", "page-002.png"]);
});

test("image export reports invalid ranges, limits, options and damaged input", async () => {
	const pdf = await makePdf(2);
	await expect(
		exportPdfToImages(pdf, { format: "png", dpi: 72, pages: [2] }),
	).rejects.toMatchObject({ code: "PAGE_OUT_OF_RANGE" });
	await expect(
		exportPdfToImages(pdf, {
			format: "png",
			dpi: 72,
			pages: [0, 1],
			maxPages: 1,
		}),
	).rejects.toMatchObject({ code: "TOO_MANY_PAGES" });
	for (const options of [
		{ format: "png", dpi: 71 },
		{ format: "png", dpi: 301 },
		{ format: "jpeg", dpi: 72, quality: 0.09 },
		{ format: "jpeg", dpi: 72, quality: 1.01 },
		{ format: "png", dpi: 72, pages: [] },
	] satisfies ExportPdfToImagesOptions[])
		await expect(exportPdfToImages(pdf, options)).rejects.toMatchObject({
			code: "INVALID_OPTIONS",
		});
	await expect(
		exportPdfToImages(new Uint8Array([1, 2, 3]), {
			format: "png",
			dpi: 72,
		}),
	).rejects.toMatchObject({ code: "PDF_DAMAGED" });
});

test("compression downsamples an oversized JPEG and reports the saved bytes", async () => {
	const pdf = await makeImagePdf();
	const result = await compressPdf(pdf, { level: "high" });
	expect(result.originalBytes).toBe(pdf.length);
	expect(result.compressedBytes).toBe(result.bytes.length);
	expect(result.savedBytes).toBe(pdf.length - result.bytes.length);
	expect(result.savedBytes).toBeGreaterThan(0);
	expect(result.imagesReencoded).toBe(1);
	const output = await PDFDocument.load(result.bytes);
	const image = output.context
		.enumerateIndirectObjects()
		.map(([, object]) => object)
		.find(
			(object): object is PDFRawStream =>
				object instanceof PDFRawStream &&
				object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"),
		);
	if (!image) throw new Error("missing image");
	const width = image.dict.lookup(PDFName.of("Width"), PDFNumber).asNumber();
	const height = image.dict.lookup(PDFName.of("Height"), PDFNumber).asNumber();
	expect(width).toBeLessThanOrEqual(458);
	expect(height).toBeLessThanOrEqual(305);
	expect(width / height).toBeCloseTo(4 / 3, 1);
	expect(image.dict.get(PDFName.of("Filter"))).toBe(PDFName.of("DCTDecode"));
});

test("compression reencodes a Flate RGB image", async () => {
	const png = new PNG({ width: 700, height: 500 });
	randomFillSync(png.data);
	for (let index = 3; index < png.data.length; index += 4)
		png.data[index] = 255;
	const doc = await PDFDocument.create();
	const image = await doc.embedPng(PNG.sync.write(png, { colorType: 2 }));
	doc.addPage([350, 250]).drawImage(image, {
		x: 0,
		y: 0,
		width: 350,
		height: 250,
	});
	const result = await compressPdf(await doc.save(), { level: "medium" });
	expect(result.imagesReencoded).toBe(1);
	expect(result.savedBytes).toBeGreaterThan(0);
	const output = await PDFDocument.load(result.bytes);
	const stream = output.context
		.enumerateIndirectObjects()
		.map(([, object]) => object)
		.find(
			(object): object is PDFRawStream =>
				object instanceof PDFRawStream &&
				object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"),
		);
	if (!stream) throw new Error("missing image");
	expect(stream.dict.get(PDFName.of("Filter"))).toBe(PDFName.of("DCTDecode"));
	const width = stream.dict.lookup(PDFName.of("Width"), PDFNumber).asNumber();
	const height = stream.dict.lookup(PDFName.of("Height"), PDFNumber).asNumber();
	expect(width).toBeLessThanOrEqual(700);
	expect(height).toBeLessThanOrEqual(500);
});

test("compression rejects invalid input and damaged PDFs", async () => {
	const pdf = await makePdf(1);
	await expect(
		compressPdf(pdf, { level: "unknown" as never }),
	).rejects.toMatchObject({ code: "INVALID_OPTIONS" });
	await expect(
		compressPdf(new Uint8Array(), { level: "low" }),
	).rejects.toMatchObject({ code: "PDF_DAMAGED" });
	await expect(
		compressPdf(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
			level: "medium",
		}),
	).rejects.toMatchObject({ code: "PDF_DAMAGED" });
});

test("converter availability stays false without a configured absolute executable", async () => {
	for (const key of ENV_KEYS) delete process.env[key];
	expect(await qpdfAvailable()).toBe(false);
	expect(await officeConverterAvailable()).toBe(false);
	expect(await pdfToDocxAvailable()).toBe(false);
	process.env.PDF_QPDF_PATH = "qpdf";
	process.env.PDF_OFFICE_CONVERTER_PATH = "soffice";
	process.env.PDF_DOCX_CONVERTER_PYTHON_PATH = "python";
	expect(await qpdfAvailable()).toBe(false);
	expect(await officeConverterAvailable()).toBe(false);
	expect(await pdfToDocxAvailable()).toBe(false);
	await expect(
		encryptPdf(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
			ownerPassword: "owner",
		}),
	).rejects.toMatchObject({ code: "QPDF_UNAVAILABLE" });
	await expect(
		convertOfficeToPdf(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), "a.docx"),
	).rejects.toMatchObject({ code: "OFFICE_CONVERTER_UNAVAILABLE" });
	await expect(
		convertPdfToDocx(new Uint8Array([0x25, 0x50, 0x44, 0x46])),
	).rejects.toMatchObject({ code: "PDF_TO_DOCX_UNAVAILABLE" });
});

test("the unified barrel exposes the phase 3 error type", () => {
	const error = new Phase3EngineError("TEST", "测试");
	expect(error).toBeInstanceOf(Error);
	expect(error.code).toBe("TEST");
	expect(error.message).toBe("测试");
});

describe.skipIf(process.platform === "win32")(
	"external converter adapters",
	() => {
		test("qpdf encrypts, decrypts and reports wrong passwords without leaking arguments", async () => {
			const directory = await tempDir();
			try {
				const pdf = await makePdf(1);
				await writeFile(join(directory, "input.pdf"), pdf);
				const qpdf = await shell(
					directory,
					"qpdf",
					`#!/bin/sh
dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ "$1" = "--version" ]; then
  echo "qpdf version 11.9.1"
  exit 0
fi
printf '%s\\n' "$@" > "$dir/args.txt"
case "$*" in
  *--password=wrong*) echo "invalid password" >&2; exit 2 ;;
esac
seen=0
input=
output=
for arg in "$@"; do
  if [ "$seen" = "1" ]; then
    if [ -z "$input" ]; then input="$arg"; else output="$arg"; fi
  fi
  if [ "$arg" = "--" ]; then seen=1; fi
done
cp "$input" "$output"
`,
				);
				process.env.PDF_QPDF_PATH = qpdf;
				expect(await qpdfAvailable()).toBe(true);
				const encrypted = await encryptPdf(pdf, {
					userPassword: "-user",
					ownerPassword: "-owner",
					allowPrint: false,
					allowCopy: false,
					allowModify: false,
				});
				expect([...encrypted.subarray(0, 5)]).toEqual([
					0x25, 0x50, 0x44, 0x46, 0x2d,
				]);
				const encryptArgs = await readArgs(directory);
				expect(encryptArgs).toContain("--encrypt");
				expect(encryptArgs).toContain("--user-password=-user");
				expect(encryptArgs).toContain("--owner-password=-owner");
				expect(encryptArgs).toContain("--bits=256");
				expect(encryptArgs).toContain("--print=none");
				expect(encryptArgs).toContain("--modify=none");
				expect(encryptArgs).toContain("--extract=n");
				expect(encryptArgs).not.toContain("-user");
				await decryptPdf(encrypted, { password: "secret" });
				const decryptArgs = await readArgs(directory);
				expect(decryptArgs).toContain("--decrypt");
				expect(decryptArgs).toContain("--password=secret");
				expect(decryptArgs.at(-2)).toBe("--");
				await expect(
					decryptPdf(encrypted, { password: "wrong" }),
				).rejects.toMatchObject({ code: "PDF_WRONG_PASSWORD" });
			} finally {
				await rm(directory, { recursive: true, force: true });
			}
		});

		test("the office adapter validates extensions and signatures and converts through an isolated profile", async () => {
			const directory = await tempDir();
			try {
				const pdf = await makePdf(1);
				await writeFile(join(directory, "output.pdf"), pdf);
				const converter = await shell(
					directory,
					"soffice",
					`#!/bin/sh
dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ "$1" = "--headless" ] && [ "$2" = "--version" ]; then
  echo "LibreOffice 24.2.0.3 420(Build:2)"
  exit 0
fi
printf '%s\\n' "$@" > "$dir/args.txt"
outdir=
input=
while [ $# -gt 0 ]; do
  case "$1" in
    --outdir) outdir="$2"; shift 2 ;;
    --convert-to) shift 2 ;;
    -env:*) shift ;;
    --headless|--nologo|--nodefault|--norestore) shift ;;
    *) input="$1"; shift ;;
  esac
done
cp "$dir/output.pdf" "$outdir/input.pdf"
`,
				);
				process.env.PDF_OFFICE_CONVERTER_PATH = converter;
				expect(await officeConverterAvailable()).toBe(true);
				const docx = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
				const output = await convertOfficeToPdf(docx, "report.docx");
				expect((await PDFDocument.load(output)).getPageCount()).toBe(1);
				const args = await readArgs(directory);
				expect(
					args.some((arg) => arg.startsWith("-env:UserInstallation=file://")),
				).toBe(true);
				expect(args).toContain("--convert-to");
				expect(args).toContain("--outdir");
				await expect(
					convertOfficeToPdf(docx, "report.txt"),
				).rejects.toMatchObject({ code: "UNSUPPORTED_OFFICE_FORMAT" });
				await expect(
					convertOfficeToPdf(
						Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0]),
						"report.docx",
					),
				).rejects.toMatchObject({ code: "OFFICE_FILE_INVALID" });
				const legacy = await convertOfficeToPdf(
					Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 1]),
					"legacy.doc",
				);
				expect((await PDFDocument.load(legacy)).getPageCount()).toBe(1);
				delete process.env.PDF_OFFICE_CONVERTER_PATH;
				process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH = converter;
				expect(await officeConverterAvailable()).toBe(true);
			} finally {
				await rm(directory, { recursive: true, force: true });
			}
		});

		test("the Word adapter probes pdf2docx, forwards page bounds and validates the docx package", async () => {
			const directory = await tempDir();
			try {
				const pdf = await makePdf(2);
				const archive = new JSZip();
				archive.file("word/document.xml", "<w:document/>");
				await writeFile(
					join(directory, "output.docx"),
					await archive.generateAsync({ type: "nodebuffer" }),
				);
				const python = await shell(
					directory,
					"python",
					`#!/bin/sh
dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ "$1" = "-c" ]; then exit 0; fi
printf '%s\\n' "$@" > "$dir/args.txt"
out=
while [ $# -gt 0 ]; do
  case "$1" in
    --output) out="$2"; shift 2 ;;
    *) shift ;;
  esac
done
cp "$dir/output.docx" "$out"
`,
				);
				process.env.PDF_DOCX_CONVERTER_PYTHON_PATH = python;
				expect(await pdfToDocxAvailable()).toBe(true);
				const output = await convertPdfToDocx(pdf, {
					startPage: 1,
					endPage: 2,
				});
				const docx = await JSZip.loadAsync(output);
				expect(docx.file("word/document.xml")).toBeTruthy();
				const args = await readArgs(directory);
				expect(args).toContain("--start-page");
				expect(args).toContain("1");
				expect(args).toContain("--end-page");
				expect(args).toContain("2");
				await expect(
					convertPdfToDocx(pdf, { startPage: 0 }),
				).rejects.toMatchObject({ code: "INVALID_OPTIONS" });
				await expect(
					convertPdfToDocx(pdf, { endPage: 3 }),
				).rejects.toMatchObject({ code: "INVALID_OPTIONS" });
				await expect(
					convertPdfToDocx(pdf, { startPage: 2, endPage: 1 }),
				).rejects.toMatchObject({ code: "INVALID_OPTIONS" });
			} finally {
				await rm(directory, { recursive: true, force: true });
			}
		});
	},
);
