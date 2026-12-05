import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { Button } from "@crm/ui/components/button";
import { FieldGroup } from "@crm/ui/components/field";
import {
	ListEmpty,
	ListFooter,
	ListSearch,
	ListWorkspace,
} from "@crm/ui/components/list-workspace";
import { SimpleTable } from "@crm/ui/components/simple-table";
import {
	AssistantSurface,
	WorkspaceBrand,
} from "@crm/ui/components/workspace-brand";
import { renderToStaticMarkup } from "react-dom/server";
import { localizeUiText } from "../lib/ui-text";

describe("list workspace layout contracts", () => {
	it("localizes new labels without converting interpolated business values", () => {
		expect(localizeUiText("zh-Hant", "产品目录", "Product catalog")).toBe(
			"產品目錄",
		);
		expect(localizeUiText("en", "产品目录", "Product catalog")).toBe(
			"Product catalog",
		);
		expect(
			localizeUiText("zh-Hant", {
				parts: ["共 ", " 项，第 ", " 页"],
				values: [25, 2],
			}),
		).toBe("共 25 項，第 2 頁");
		expect(
			localizeUiText("zh-Hant", { parts: ["", ""], values: ["客户公司"] }),
		).toBe("客户公司");
	});
	it("keeps search bounded without changing editing form defaults", () => {
		const search = renderToStaticMarkup(
			<ListSearch aria-label="Search">
				<input aria-label="Name" />
				<Button type="submit">Search</Button>
			</ListSearch>,
		);
		expect(search).toContain("sm:w-80");
		expect(search).toContain('aria-label="Search"');
		expect(search).toContain('type="submit"');
		expect(renderToStaticMarkup(<FieldGroup />)).toContain("flex-col");
	});
	it("groups pagination horizontally and preserves disabled controls", () => {
		const html = renderToStaticMarkup(
			<ListFooter summary="0 results">
				<Button disabled>Previous</Button>
				<Button disabled>Next</Button>
			</ListFooter>,
		);
		expect(html).toContain("flex-wrap");
		expect(html).not.toContain("flex-col");
		expect(html.match(/disabled=""/g)?.length).toBe(2);
		expect(html).toContain("0 results");
	});
	it("uses a readable list table without changing default embedded tables", () => {
		const columns = [{ header: "Name" }];
		expect(
			renderToStaticMarkup(
				<SimpleTable variant="list" columns={columns}>
					{null}
				</SimpleTable>,
			),
		).toContain("text-sm");
		expect(
			renderToStaticMarkup(<SimpleTable columns={columns}>{null}</SimpleTable>),
		).toContain("text-xs");
	});
	it("renders a bounded surface and truthful empty state", () => {
		const html = renderToStaticMarkup(
			<ListWorkspace>
				<ListEmpty title="No matches" description="Change filters" />
			</ListWorkspace>,
		);
		expect(html).toContain('data-slot="list-workspace"');
		expect(html).toContain('data-slot="empty"');
		expect(html).toContain("No matches");
		expect(html).toContain("Change filters");
	});
	it("keeps a hidden assistant hidden and its visible surface inside the viewport", () => {
		expect(
			renderToStaticMarkup(<AssistantSurface expanded={false} hidden />),
		).toContain('class="hidden"');
		const visible = renderToStaticMarkup(<AssistantSurface expanded={false} />);
		expect(visible).toContain("min(400px,100vw)");
		expect(visible).toContain("h-dvh");
	});
	it("portals the assistant outside the header stacking context", () => {
		const source = readFileSync(
			new URL("../components/global-chat.tsx", import.meta.url),
			"utf8",
		);
		expect(source).toMatch(
			/<AssistantPortal>\s*<GlobalChatPanel[\s\S]*?<\/AssistantPortal>/,
		);
	});
	it("retains the actual workspace name without inventing a brand asset", () => {
		const html = renderToStaticMarkup(
			<WorkspaceBrand href="/ingcho">ingcho CRM</WorkspaceBrand>,
		);
		expect(html).toContain("ingcho CRM");
		expect(html).toContain('href="/ingcho"');
		expect(html).not.toContain("<svg");
	});
});
