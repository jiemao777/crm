import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const chrome = [
	process.env.CHROME_PATH,
	"C:/Program Files/Google/Chrome/Application/chrome.exe",
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	"/usr/bin/google-chrome",
	"/usr/bin/chromium",
].find((path) => path && existsSync(path));

test.skipIf(!chrome)(
	"list reading replaces the message list and returns to it in both styles",
	async () => {
		const dir = await mkdtemp(join(tmpdir(), "crm-mail-reading-"));
		let browser;
		let server;
		try {
			const require = createRequire(import.meta.url);
			const plugin = require.resolve("@tailwindcss/postcss");
			const postcss = createRequire(plugin)("postcss");
			const styles = fileURLToPath(
				new URL("../../../packages/ui/src/styles/globals.css", import.meta.url),
			);
			const globalCss = await postcss([require(plugin)()]).process(
				await readFile(styles, "utf8"),
				{ from: styles },
			);
			const stylesheet = join(dir, "styles.css");
			await writeFile(stylesheet, globalCss.css);
			server = Bun.spawn(
				[
					process.execPath,
					fileURLToPath(
						new URL("./mail-priority.browser-server.ts", import.meta.url),
					),
					"--ephemeral",
					"--stylesheet",
					stylesheet,
				],
				{
					stdout: "pipe",
					env: {
						...process.env,
						DATABASE_URL: "postgresql://fixture@127.0.0.1:1/unused",
					},
				},
			);
			const { value } = await server.stdout.getReader().read();
			const { url } = JSON.parse(new TextDecoder().decode(value));
			browser = await chromium.launch({
				executablePath: chrome,
				headless: true,
			});
			for (const style of ["classic", "lark"]) {
				for (const width of [1440, 1100, 390]) {
					const page = await browser.newPage({
						viewport: { width, height: 860 },
					});
					await page.addInitScript(
						(style) => localStorage.setItem("crm-ui-style", style),
						style,
					);
					const route = new URL("/qa/mail?mode=settings", url);
					await page.goto(route.href);
					const readingMode = page.getByRole("radiogroup", {
						name: "邮件阅读模式",
					});
					const split = readingMode.getByRole("radio", { name: /^启用/ });
					const full = readingMode.getByRole("radio", { name: /^停用/ });
					await split.waitFor();
					expect(await split.isChecked()).toBe(true);
					await full.click();
					await page.getByText("邮件偏好有未保存的更改").waitFor();
					await page.getByRole("button", { name: "取消", exact: true }).click();
					expect(await split.isChecked()).toBe(true);
					await full.click();
					await page.getByRole("button", { name: "保存邮件偏好" }).click();
					await page.getByText("邮件偏好已保存").waitFor();
					await page
						.getByRole("button", { name: "mailbox", exact: true })
						.click();
					const list = page.locator('[data-slot="mail-thread-list"]');
					const reader = page.locator('[data-slot="mail-reading"]');
					const back = reader.locator("[data-mail-reading-back]");
					const entry = list.locator('[data-slot="mail-conversation"]').first();
					await entry.click();
					await reader
						.getByText("The full quotation ends here.", { exact: true })
						.waitFor();
					expect(
						await page
							.locator('[data-slot="mail-workspace"]')
							.getAttribute("data-reading-mode"),
					).toBe("list");
					expect(await page.locator("html").getAttribute("data-ui-style")).toBe(
						style,
					);
					expect(await list.isVisible()).toBe(false);
					expect(await back.isVisible()).toBe(true);
					if (width >= 1280) {
						const toggle = page.locator(
							'[data-slot="mail-customer-edge-toggle"]',
						);
						const panel = page.locator('[data-slot="mail-customer-panel"]');
						if (!(await panel.isVisible())) await toggle.click();
						const panelBounds = await panel.boundingBox();
						const columns = await page
							.locator('[data-slot="mail-columns"]')
							.boundingBox();
						expect(panelBounds.x + panelBounds.width).toBeCloseTo(
							columns.x + columns.width,
							0,
						);
						await toggle.click();
						await panel.waitFor({ state: "hidden" });
					}
					const bounds = await reader.boundingBox();
					const columns = await page
						.locator('[data-slot="mail-columns"]')
						.boundingBox();
					expect(bounds.x + bounds.width).toBeCloseTo(
						columns.x + columns.width,
						0,
					);
					expect(
						await page.evaluate(
							() => document.documentElement.scrollWidth <= innerWidth,
						),
					).toBe(true);
					await back.click();
					await entry.waitFor();
					expect(await reader.isVisible()).toBe(false);
					await page.close();
				}
			}
			const page = await browser.newPage();
			await page.goto(
				new URL("/qa/mail?mode=mailbox&thread=missing&readingMode=list", url)
					.href,
			);
			const reader = page.locator('[data-slot="mail-reading"]');
			await reader.getByText(/synthetic-thread/).waitFor();
			await reader.locator("[data-mail-reading-back]").click();
			await page.locator('[data-slot="mail-conversation"]').first().waitFor();
		} finally {
			await browser?.close();
			server?.kill();
			if (server) await server.exited;
			await rm(dir, { recursive: true, force: true });
		}
	},
	60000,
);
