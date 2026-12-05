import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { chromium, type Page } from "playwright-core";

export async function startMailBrowser() {
	const executablePath = [
		process.env.CHROME_PATH,
		"C:/Program Files/Google/Chrome/Application/chrome.exe",
		"/usr/bin/chromium",
		"/usr/bin/google-chrome",
		"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	].find((path) => path && existsSync(path));
	const browser = await chromium.launch({ executablePath, headless: true });
	const context = await browser.newContext({
		locale: "en-US",
		viewport: { width: 1280, height: 900 },
	});
	const pages = new Map<string, Page>();
	async function request(path: string, body?: string) {
		const url = new URL(path, "http://127.0.0.1/");
		if (url.pathname === "/new" && body) {
			const page = await context.newPage();
			await page.goto(body, { waitUntil: "commit" });
			const targetId = randomUUID();
			pages.set(targetId, page);
			return { targetId };
		}
		const target = url.searchParams.get("target");
		const page = target && pages.get(target);
		if (!page) throw new Error("Unknown owned browser page");
		switch (url.pathname) {
			case "/eval":
				if (!body) throw new Error("Missing browser check");
				return { value: await page.evaluate(body) };
			case "/navigate":
				if (!body) throw new Error("Missing fixture URL");
				await page.goto(body, { waitUntil: "commit" });
				break;
			case "/mailbox-action": {
				if (!body) throw new Error("Missing mailbox action");
				const scope = url.searchParams.has("frame")
					? page.frameLocator("iframe").first()
					: page;
				await scope
					.getByRole("button", { name: "More mailbox actions", exact: true })
					.click();
				await scope.getByRole("menuitem", { name: body, exact: true }).click();
				break;
			}
			case "/screenshot": {
				const file = url.searchParams.get("file");
				if (!file) throw new Error("Missing screenshot path");
				await page.screenshot({ path: file });
				break;
			}
			case "/close":
				await page.close();
				pages.delete(target);
				break;
			default:
				throw new Error("Unsupported browser fixture command");
		}
		return {};
	}
	return { request, stop: () => browser.close() };
}
