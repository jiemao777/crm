import { expect, test } from "bun:test";
import { Button } from "@crm/ui/components/button";
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsNotice,
	SettingsPage,
	SettingsPageHeader,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SettingsTabs } from "@crm/ui/components/settings-tabs";
import { SimpleTable } from "@crm/ui/components/simple-table";
import { Tabs, TabsTrigger } from "@crm/ui/components/tabs";
import { renderToStaticMarkup } from "react-dom/server";

test("settings page variants preserve the title and optional description", () => {
	for (const variant of ["tabs", "card"] as const) {
		const markup = renderToStaticMarkup(
			<SettingsPage variant={variant}>
				<SettingsPageHeader title="企业设置" description="设置说明" />
			</SettingsPage>,
		);
		expect(markup).toContain(`data-variant="${variant}"`);
		expect(markup).toContain(
			'<h1 data-slot="settings-page-title">企业设置</h1>',
		);
		expect(markup).toContain("设置说明");
	}
});

test("settings tabs keep their accessible name and scroll controls", () => {
	const markup = renderToStaticMarkup(
		<Tabs defaultValue="groups">
			<SettingsTabs
				aria-label="客户设置"
				previousLabel="向左滚动标签"
				nextLabel="向右滚动标签"
			>
				<TabsTrigger value="groups">客户分组</TabsTrigger>
			</SettingsTabs>
		</Tabs>,
	);
	expect(markup).toContain('data-variant="settings"');
	expect(markup).toContain('aria-label="客户设置"');
	expect(markup).toContain('aria-label="向右滚动标签"');
	expect(markup).toContain('aria-selected="true"');
});

test("settings controls wrap, and opt-in table density leaves default tables alone", () => {
	const markup = renderToStaticMarkup(
		<>
			<SettingsNotice>分组说明</SettingsNotice>
			<SettingsActionBar actions={<Button>添加分组</Button>}>
				<h2>分组设置</h2>
			</SettingsActionBar>
			<SimpleTable columns={[{ header: "分组名称" }]} density="settings" />
			<SettingsRowActions>
				<Button variant="destructive-link">删除</Button>
			</SettingsRowActions>
			<SettingsEmpty>暂无分组</SettingsEmpty>
		</>,
	);
	expect(markup).toContain('role="note"');
	expect(markup).toContain(
		'data-slot="settings-action-bar" class="flex min-w-0 flex-wrap',
	);
	expect(markup).toContain('data-density="settings"');
	expect(markup).toContain('data-variant="destructive-link"');
	expect(markup).toContain("暂无分组");
	expect(renderToStaticMarkup(<SimpleTable columns={[]} />)).not.toContain(
		"data-density",
	);
});
