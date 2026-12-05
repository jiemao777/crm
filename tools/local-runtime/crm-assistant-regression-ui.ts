import type { Locator, Page } from "playwright-core";

export const packingDimensions =
	/\b(?:carton(?:\s*\/\s*pack(?:ing|aging))?|pack(?:ing|aging))\s+(?:dimensions|size)\b/i;

export const button = (region: Page | Locator, name: string) =>
	region.getByRole("button", { name, exact: true });
export const field = (region: Locator, name: string | RegExp) =>
	region.getByRole("textbox", { name, exact: typeof name === "string" });
export const dialog = (page: Page, name: string) =>
	page.getByRole("dialog", { name, exact: true });
export const instruction = (surface: Locator) =>
	field(surface, "给 AI 的补充说明（可选）");

export async function openAssistantTask(page: Page, name: string) {
	const trigger = button(page, "打开聊天");
	if (await trigger.isVisible()) await trigger.click();
	await button(page.locator("#global-assistant"), name).click();
	const surface = dialog(page, name);
	await surface.waitFor();
	return surface;
}

export async function cancel(surface: Locator) {
	await button(surface, "取消").click();
	await surface.waitFor({ state: "hidden" });
}

export async function generated(
	result: Locator,
	dialog: Locator,
	timeout = 55000,
) {
	const alert = dialog.getByRole("alert");
	await result.or(alert).first().waitFor({ timeout });
	if (await alert.isVisible()) throw new Error(await alert.innerText());
}

