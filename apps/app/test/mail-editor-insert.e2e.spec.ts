import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Browser, chromium } from "playwright-core";

type Check = { name: string; passed: boolean; detail: string };

const chrome = [
	process.env.CHROME_PATH,
	"C:/Program Files/Google/Chrome/Application/chrome.exe",
	"C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	"/usr/bin/google-chrome",
	"/usr/bin/chromium",
].find((path): path is string => Boolean(path && existsSync(path)));

test.skipIf(!chrome)(
	"the mail editor accepts programmatic insertion while compose holds its work lock",
	async () => {
		const build = await Bun.build({
			entrypoints: [
				fileURLToPath(
					new URL("./mail-editor-insert.browser.tsx", import.meta.url),
				),
			],
			target: "browser",
			define: { "process.env.NODE_ENV": JSON.stringify("production") },
			minify: true,
		});
		if (!build.success) throw new Error(build.logs.map(String).join("\n"));
		const script = build.outputs.find((output) => output.path.endsWith(".js"));
		if (!script) throw new Error("Editor fixture bundle missing.");
		const token = crypto.randomUUID();
		const { promise: result, resolve } = Promise.withResolvers<Check[]>();
		const server = Bun.serve({
			hostname: "127.0.0.1",
			port: 0,
			async fetch(request) {
				const url = new URL(request.url);
				if (url.pathname === "/")
					return new Response(
						`<!doctype html><html lang="zh-CN" translate="no"><head><meta charset="utf-8"></head><body><div id="root" data-token="${token}"></div><script type="module" src="/bundle.js"></script></body></html>`,
						{ headers: { "content-type": "text/html;charset=utf-8" } },
					);
				if (url.pathname === "/bundle.js")
					return new Response(script, {
						headers: { "content-type": "application/javascript" },
					});
				if (
					url.pathname === "/result" &&
					request.method === "POST" &&
					request.headers.get("x-fixture-token") === token
				) {
					const body = (await request.json()) as { checks: Check[] };
					resolve(body.checks);
					return Response.json({ received: true });
				}
				return new Response("Not found", { status: 404 });
			},
		});
		let browser: Browser | undefined;
		try {
			browser = await chromium.launch({
				executablePath: chrome,
				headless: true,
			});
			const page = await browser.newPage();
			await page.goto(server.url.toString());
			const checks = await Promise.race([
				result,
				new Promise<never>((_, reject) =>
					setTimeout(
						() => reject(new Error("Editor fixture timed out.")),
						45000,
					),
				),
			]);
			expect(checks.length).toBe(15);
			for (const check of checks)
				expect({
					name: check.name,
					passed: check.passed,
					detail: check.detail,
				}).toEqual({
					name: check.name,
					passed: true,
					detail: check.detail,
				});
		} finally {
			try {
				await browser?.close();
			} finally {
				server.stop(true);
			}
		}
	},
	60000,
);

test.skipIf(!chrome)(
	"compose saves dropped files and inline images and previews formatting",
	async () => {
		const server = Bun.spawn(
			[
				process.execPath,
				fileURLToPath(
					new URL("./mail-compose-defaults.browser-server.ts", import.meta.url),
				),
				"--stylesheet",
				fileURLToPath(
					new URL(
						"../../../packages/ui/src/styles/mail-editor-image.css",
						import.meta.url,
					),
				),
			],
			{ stdout: "pipe", stderr: "inherit", windowsHide: true },
		);
		const reader = server.stdout.getReader();
		const decoder = new TextDecoder();
		let output = "";
		try {
			while (!output.includes("\n")) {
				const chunk = await reader.read();
				if (chunk.done)
					throw new Error("Compose fixture exited before startup.");
				output += decoder.decode(chunk.value, { stream: true });
			}
			const { url } = JSON.parse(output.split("\n")[0] ?? "");
			const browser = await chromium.launch({
				executablePath: chrome,
				headless: true,
			});
			try {
				const page = await browser.newPage();
				page.setDefaultTimeout(8000);
				await page.goto(`${url}?lang=en&layout=dialog&upload=fixture`);
				await page
					.getByRole("button", { name: "Open saved new draft with defaults" })
					.click();
				const body = page.locator(".ProseMirror");
				await body.waitFor();
				const size = page.locator('[data-slot="mail-compose-size"]');
				const initialSize = await size.innerText();
				const drop = (selector: string, names: string[]) =>
					page.evaluate(
						({ selector, names }) => {
							const target = document.querySelector(selector);
							if (!target) throw new Error("Drop target unavailable.");
							const dataTransfer = new DataTransfer();
							for (const name of names) {
								const gif = name.endsWith(".gif");
								const bytes = gif
									? Uint8Array.from(
											atob(
												"R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
											),
											(byte) => byte.charCodeAt(0),
										)
									: new Uint8Array(
											name === "large.txt" ? 10 * 1024 * 1024 + 1 : 1000,
										);
								dataTransfer.items.add(
									new File([bytes], name, {
										type: gif ? "image/gif" : "text/plain",
									}),
								);
							}
							const bounds = target.getBoundingClientRect();
							const init = {
								dataTransfer,
								bubbles: true,
								cancelable: true,
								clientX: bounds.x + 10,
								clientY: bounds.y + 10,
							};
							return ["dragover", "drop"].map(
								(event) => !target.dispatchEvent(new DragEvent(event, init)),
							);
						},
						{ selector, names },
					);
				expect(
					await drop(".ProseMirror", ["report.txt", "inline.gif", "large.txt"]),
				).toEqual([true, true]);
				await page.getByText("report.txt", { exact: true }).waitFor();
				await body.locator('img[alt="inline.gif"]').waitFor();
				await page.waitForFunction(
					() =>
						document
							.querySelector(".ProseMirror")
							?.getAttribute("contenteditable") === "true",
				);
				expect(await page.getByText("large.txt", { exact: true }).count()).toBe(
					0,
				);
				expect(await size.innerText()).not.toBe(initialSize);
				expect(
					await drop('[data-slot="mail-compose-footer"]', [
						"report.txt",
						"attached.gif",
					]),
				).toEqual([true, true]);
				await page.getByText("attached.gif", { exact: true }).waitFor();
				expect(
					await page.getByText("report.txt", { exact: true }).count(),
				).toBe(1);
				expect(await body.locator("img[data-mail-asset]").count()).toBe(1);
				const pasted = await page.evaluate(async () => {
					const target = document.querySelector(".ProseMirror");
					if (!target) throw new Error("Paste target unavailable.");
					const canvas = document.createElement("canvas");
					canvas.width = 120;
					canvas.height = 60;
					const blob = await new Promise<Blob | null>((resolve) =>
						canvas.toBlob(resolve),
					);
					if (!blob) throw new Error("Missing clipboard image.");
					const dataTransfer = new DataTransfer();
					dataTransfer.items.add(
						new File([blob], "pasted.png", { type: "image/png" }),
					);
					return target.dispatchEvent(
						new ClipboardEvent("paste", {
							clipboardData: dataTransfer,
							bubbles: true,
							cancelable: true,
						}),
					);
				});
				expect(pasted).toBe(false);
				const pastedImage = body.locator('img[alt="pasted.png"]');
				await pastedImage.click();
				expect(await body.locator("img[data-mail-asset]").count()).toBe(2);
				const handle = body
					.locator('.mail-editor-image-resize[data-selected="true"]')
					.getByRole("button", { name: "Resize image" });
				const corner = await handle.boundingBox();
				if (!corner) throw new Error("Missing resize handle.");
				const x = corner.x + corner.width / 2;
				const y = corner.y + corner.height / 2;
				await page.mouse.move(x, y);
				await page.mouse.down();
				await page.mouse.move(x - 40, y - 20, { steps: 5 });
				await page.mouse.up();
				expect(await pastedImage.getAttribute("width")).toBe("80");
				expect(await pastedImage.boundingBox()).toMatchObject({
					width: 80,
					height: 40,
				});
				expect(await drop("main", ["outside.txt"])).toEqual([true, true]);
				expect(
					await page.getByText("outside.txt", { exact: true }).count(),
				).toBe(0);
				expect(await page.title()).toBe("Isolated compose defaults and paste");
				await body.press("ControlOrMeta+a");
				await page
					.getByRole("combobox", { name: "Text highlight" })
					.press("Enter");
				await page.getByRole("option", { name: "#FFF2A8" }).click();
				await body.locator('span[style*="background-color"]').first().waitFor();
				await page
					.getByRole("combobox", { name: "Line spacing" })
					.press("Enter");
				await page.getByRole("option", { name: "1.5", exact: true }).click();
				await body.locator('p[style*="line-height"]').waitFor();
				await page
					.getByRole("button", { name: "Preview", exact: true })
					.click();
				const preview = page.getByRole("dialog", { name: "Message preview" });
				await preview.waitFor();
				const html = await preview.locator("iframe").getAttribute("srcdoc");
				expect(html).toContain('alt="pasted.png" width="80"');
				expect(html).toContain("line-height:1.5");
				expect(html).toContain("background-color:#FFF2A8");
				expect(html).toContain("/api/mail/attachments/draft/");
				await preview
					.getByRole("button", { name: "Close", exact: true })
					.click();
				await page
					.locator('[data-slot="mail-compose"]')
					.getByRole("button", { name: "Close", exact: true })
					.first()
					.click();
				await page
					.getByRole("button", { name: "Open saved new draft with defaults" })
					.click();
				await body.locator('img[alt="inline.gif"]').waitFor();
				expect(await pastedImage.getAttribute("width")).toBe("80");
				expect(await body.locator('p[style*="line-height"]').count()).toBe(1);
				expect(
					await body.locator('span[style*="background-color"]').count(),
				).toBeGreaterThan(0);
			} finally {
				await browser.close();
			}
		} finally {
			server.kill();
			await server.exited;
		}
	},
	30000,
);
