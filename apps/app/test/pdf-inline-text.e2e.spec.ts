import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const chrome = [
	process.env.CHROME_PATH,
	"C:/Program Files/Google/Chrome/Application/chrome.exe",
	"/usr/bin/google-chrome",
	"/usr/bin/chromium",
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((p): p is string => !!p && existsSync(p));
test.skipIf(!chrome)(
	"inline input commits on Enter and blur, cancels on Escape and protects typed text during local recognition",
	async () => {
		const build = await Bun.build({
			entrypoints: [join(import.meta.dir, "pdf-inline-text.browser.tsx")],
			target: "browser",
			define: { "process.env.NODE_ENV": JSON.stringify("production") },
		});
		if (!build.success) throw new Error(build.logs.join("\n"));
		const server = Bun.serve({
			hostname: "127.0.0.1",
			port: 0,
			fetch: (req) =>
				new URL(req.url).pathname === "/app.js"
					? new Response(build.outputs[0], {
							headers: { "content-type": "text/javascript" },
						})
					: new Response(
							'<!doctype html><meta charset="utf-8"><main></main><script src="/app.js" type="module"></script>',
							{ headers: { "content-type": "text/html" } },
						),
		});
		try {
			const browser = await chromium.launch({
				executablePath: chrome,
				headless: true,
			});
			try {
				const page = await browser.newPage();
				page.setDefaultTimeout(5000);
				const original = page.getByText("真实文字"),
					scan = page.getByText("扫描文字"),
					input = page.getByRole("textbox", { name: "就地编辑文字" });
				await page.goto(server.url.href);
				await original.click();
				expect(await input.inputValue()).toBe("原文");
				await input.fill("甲".repeat(1000));
				await page.getByText("文字超出页面或原行宽度，请缩短文字").waitFor();
				expect(await input.inputValue()).toBe("原文");
				await input.fill("取消");
				await input.press("Escape");
				expect(await page.locator("output").textContent()).toBe("");
				await original.click();
				await input.fill("完成");
				await input.press("Enter");
				expect(await page.locator("output").textContent()).toBe("完成");
				await scan.click();
				await page.getByText("未识别到原文，请直接输入").waitFor();
				await input.fill("手动");
				await page.getByRole("button", { name: "完成" }).click();
				expect(await page.locator("output").textContent()).toBe("手动");
				await page.goto(server.url.href + "?multiline");
				await original.click();
				await input.fill("甲");
				await input.press("End");
				await input.press("Enter");
				await input.press("B");
				expect(await input.inputValue()).toBe("甲\nB");
				await input.press("Control+Enter");
				expect(await page.locator("output").textContent()).toBe("甲\nB");
				await page.goto(server.url.href + "?style");
				await original.click();
				await page.getByLabel("字号", { exact: true }).fill("12.5");
				await page.getByLabel("颜色", { exact: true }).fill("#914123");
				await page.getByLabel("字体", { exact: true }).selectOption("serif");
				await input.press("Enter");
				expect(
					JSON.parse((await page.locator("output").textContent())!),
				).toMatchObject({
					text: "原文",
					fontSize: 12.5,
					color: "#914123",
					fontFamily: "serif",
				});
				await page.goto(server.url.href + "?ocr=ABC");
				await scan.click();
				await page.waitForFunction(
					() => document.querySelector("textarea")?.value === "ABC",
				);
				expect(
					await input.evaluate((n) => (n as HTMLTextAreaElement).selectionEnd),
				).toBe(3);
				await input.press("Escape");
				await scan.click();
				await input.fill("保留输入");
				await page.waitForTimeout(180);
				expect(await input.inputValue()).toBe("保留输入");
				await input.press("Enter");
				expect(await page.locator("output").textContent()).toBe("保留输入");
			} finally {
				await browser.close();
			}
		} finally {
			server.stop(true);
		}
	},
	30000,
);
