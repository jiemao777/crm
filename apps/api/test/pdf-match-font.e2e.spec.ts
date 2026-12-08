import { expect, test } from "bun:test";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
import { PNG } from "pngjs";
import { PDFDocument } from "pdf-lib";
import { applyPdfEdits, pageObjects } from "../src/pdf-tools/engine";
import { editorFace } from "../src/pdf-tools/engine/font";
import { inventory } from "../src/pdf-tools/engine/page-images";
import { scanLineCrop } from "../src/pdf-tools/engine/scan-regions";
import { recognizeGray } from "../../agent/agent/lib/local-recognition";
import {
	matchFontPaths,
	sample,
	render,
} from "./fixtures/pdf-tools/match-font-sample";

function rowImage(bytes: Buffer) {
	const image = PNG.sync.read(bytes),
		row = new PNG({ width: 490, height: 92 });
	PNG.bitblt(image, row, 70, 130, row.width, row.height, 0, 0);
	return PNG.sync.write(row).toString("base64");
}
const chrome = [
	process.env.CHROME_PATH,
	"C:/Program Files/Google/Chrome/Application/chrome.exe",
	"/usr/bin/google-chrome",
	"/usr/bin/chromium",
].find((p) => p && existsSync(p));
test.skipIf(!chrome || !process.env.PDF_LAYOUT_MODEL_DIR)(
	"扫描宋体改字、撤销样式并保存可搜索的混排 PDF",
	async () => {
		const root = resolve(import.meta.dir, "../../.."),
			out = join(tmpdir(), "pdf-match-font-e2e");
		await mkdir(out, { recursive: true });
		const source = await sample(),
			orig = await render(source);
		const base = await readFile(matchFontPaths.PDF_EDITOR_CJK_FONT_PATH);
		const options = {
			fontBytes: base,
			maxPages: 1,
			acknowledgeSignatureLoss: false,
		};
		const build = await Bun.build({
			entrypoints: [join(root, "apps/app/test/pdf-match-font.browser.tsx")],
			target: "browser",
			tsconfig: join(root, "apps/app/tsconfig.json"),
			define: { "process.env.NODE_ENV": JSON.stringify("production") },
			minify: true,
		});
		if (!build.success) throw Error(build.logs.join("\n"));
		const appRequire = createRequire(join(root, "apps/app/package.json"));
		const plugin = appRequire("@tailwindcss/postcss");
		const postcss = createRequire(appRequire.resolve("@tailwindcss/postcss"))(
			"postcss",
		);
		const from = join(root, "packages/ui/src/styles/globals.css");
		const { css } = await postcss([plugin({ base: root })]).process(
			await readFile(from, "utf8"),
			{ from },
		);
		const before = { ...process.env };
		Object.assign(process.env, matchFontPaths);
		let saved: Uint8Array | undefined;
		const server = Bun.serve({
			hostname: "127.0.0.1",
			port: 0,
			async fetch(req) {
				const url = new URL(req.url),
					p = url.pathname;
				if (p === "/app.js")
					return new Response(build.outputs[0], {
						headers: { "content-type": "text/javascript" },
					});
				if (p === "/app.css")
					return new Response(css, { headers: { "content-type": "text/css" } });
				if (p.endsWith("pdf.worker.min.mjs"))
					return new Response(
						Bun.file(appRequire.resolve("pdfjs-dist/build/pdf.worker.min.mjs")),
						{ headers: { "content-type": "text/javascript" } },
					);
				if (p === "/sample")
					return Response.json({
						data: Buffer.from(source).toString("base64"),
					});
				if (p === "/objects")
					return Response.json(await pageObjects(source, 0));
				if (p.endsWith("editor-font"))
					return new Response(
						Buffer.from(
							(
								await editorFace(
									url.searchParams.get("face") ?? "",
									base,
									url.searchParams.get("weight") === "700",
								)
							).bytes,
						),
						{ headers: { "content-type": "font/ttf" } },
					);
				if (p === "/ocr") {
					const row = await req.json(),
						doc = await PDFDocument.load(source);
					const drawing = inventory(doc, 0)[0]!.find(
						(x) => x.imageId === row.imageId,
					)!;
					const crop = (await scanLineCrop(drawing, row))!;
					return Response.json(
						await recognizeGray(crop.gray, crop.width, crop.height),
					);
				}
				if (p === "/preview") {
					const bytes = await applyPdfEdits(
						source,
						{ version: 1, elements: await req.json() },
						options,
					);
					return Response.json(
						"data:image/png;base64," + (await render(bytes)).toString("base64"),
					);
				}
				if (p === "/save") {
					saved = await applyPdfEdits(source, await req.json(), options);
					return Response.json(true);
				}
				return new Response(
					'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><main></main><script src="/app.js" type="module"></script>',
					{ headers: { "content-type": "text/html" } },
				);
			},
		});
		try {
			const browser = await chromium.launch({
				executablePath: chrome,
				headless: true,
			});
			try {
				const page = await browser.newPage({
					viewport: { width: 1440, height: 900 },
				});
				page.setDefaultTimeout(12000);
				await page.goto(server.url.href);
				await page
					.getByRole("button", { name: "文字行", exact: true })
					.first()
					.dblclick();
				const input = page.getByRole("textbox", { name: "就地编辑文字" });
				await page.waitForFunction(
					() =>
						document.querySelector("textarea")?.value === "采购合同编号及金额",
				);
				expect(
					await page
						.getByRole("combobox", { name: "字体" })
						.locator("option:checked")
						.textContent(),
				).toBe("自动（宋体）");
				await page.evaluate(() => document.fonts.ready.then(() => true));
				await page.screenshot({ path: join(out, "01-auto-serif.png") });
				await input.fill("采购合同 A25");
				await page.getByRole("combobox", { name: "字体" }).selectOption("sans");
				await page.getByRole("button", { name: "加粗" }).click();
				await page.evaluate(() => document.fonts.ready.then(() => true));
				const browserWidth = await input.evaluate((el) => {
					const style = getComputedStyle(el),
						context = document.createElement("canvas").getContext("2d")!;
					context.font =
						style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
					context.fontKerning = "none";
					return context.measureText((el as HTMLTextAreaElement).value).width;
				});
				await page.screenshot({ path: join(out, "02-bold-sans.png") });
				await page.getByRole("button", { name: "确定", exact: true }).click();
				await page.getByRole("button", { name: "撤销", exact: true }).click();
				expect(
					await page
						.locator(".pdf-editor-line")
						.evaluate((el) => getComputedStyle(el).fontWeight),
				).toBe("400");
				await page.getByRole("button", { name: "撤销", exact: true }).click();
				const save = async () => {
					await Promise.all([
						page.waitForResponse(
							(res) => res.url().endsWith("/save") && res.ok(),
						),
						page.getByRole("button", { name: "保存", exact: true }).click(),
					]);
					if (!saved) throw Error("没有保存结果");
					return saved;
				};
				const auto = await save();
				const autoDoc = await PDFDocument.load(auto);
				const serifNames = autoDoc.context
					.enumerateIndirectObjects()
					.map(([, obj]) => obj.toString().slice(0, 280))
					.join("\n");
				for (const name of ["NotoSerifSC-Regular", "Tinos-Regular"])
					expect(serifNames).toContain("/BaseFont /" + name);
				await page.getByRole("button", { name: "重做", exact: true }).click();
				await page.getByRole("button", { name: "重做", exact: true }).click();
				expect(
					await page
						.locator(".pdf-editor-line")
						.evaluate((el) => getComputedStyle(el).fontWeight),
				).toBe("700");
				const final = await save();
				await writeFile(join(out, "edited.pdf"), final);
				const blocks = await pageObjects(final, 0);
				expect(
					blocks
						.filter((b) => b.kind === "text")
						.map((b) => b.text)
						.join("")
						.replaceAll(" ", ""),
				).toBe("采购合同A25");
				const textBlocks = blocks.filter((b) => b.kind === "text");
				const last = textBlocks.at(-1)!;
				expect(
					Math.abs(last.x + last.width - textBlocks[0]!.x - browserWidth),
				).toBeLessThan(1);
				const doc = await PDFDocument.load(final);
				const names = doc.context
					.enumerateIndirectObjects()
					.map(([, obj]) => obj.toString().slice(0, 280))
					.join("\n");
				for (const name of ["NotoSansSC-Bold", "Arimo-Bold"])
					expect(names).toContain("/BaseFont /" + name);
				const image = await render(final);
				await page.setContent(
					'<main style="display:flex;gap:16px;font:20px sans-serif"></main>',
				);
				await page.evaluate(
					(images) => {
						for (const [i, url] of images.entries()) {
							const figure = document.createElement("figure");
							figure.style.margin = "0";
							const caption = document.createElement("figcaption");
							caption.textContent = [
								"原扫描行 · 宋体",
								"自动匹配 · 宋体",
								"手动调整 · 黑体加粗",
							][i]!;
							const img = document.createElement("img");
							img.width = 455;
							img.src = "data:image/png;base64," + url;
							figure.append(caption, img);
							document.querySelector("main")!.append(figure);
						}
					},
					[rowImage(orig), rowImage(await render(auto)), rowImage(image)],
				);
				await page.evaluate(() =>
					Promise.all(Array.from(document.images, (img) => img.decode())),
				);
				await page
					.locator("main")
					.screenshot({ path: join(out, "03-comparison.png") });
			} finally {
				await browser.close();
			}
		} finally {
			server.stop(true);
			for (const key of Object.keys(matchFontPaths))
				if (before[key] === undefined) delete process.env[key];
				else process.env[key] = before[key];
		}
	},
	90000,
);
