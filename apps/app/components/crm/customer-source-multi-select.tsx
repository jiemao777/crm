"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { FieldDescription } from "@crm/ui/components/field";
import { FilterMultiSelect } from "@crm/ui/components/filter-multi-select";
import { Input } from "@crm/ui/components/input";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export function CustomerSourceMultiSelect({
	id,
	target,
	value,
	onChange,
	disabled,
	preserveCurrent = false,
	settingsHref,
}: {
	id?: string;
	target: "LEAD" | "CUSTOMER";
	value: string[];
	onChange: (value: string[]) => void;
	disabled?: boolean;
	preserveCurrent?: boolean;
	settingsHref?: string;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const query = useQuery(
		trpc.customerSettings.sourceOptions.queryOptions({ target }),
	);
	if (query.isPending)
		return (
			<Input
				id={id}
				disabled
				placeholder={text("正在读取来源…", "Loading sources…")}
			/>
		);
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>{query.error.message}</AlertDescription>
				<Button type="button" variant="outline" onClick={() => query.refetch()}>
					{text("重试", "Retry")}
				</Button>
			</Alert>
		);
	if (!query.data.configured && value.length < 2)
		return (
			<>
				<Input
					id={id}
					disabled={disabled}
					value={value[0] ?? ""}
					placeholder={text("请输入客户来源", "Enter customer source")}
					maxLength={100}
					onChange={(event) =>
						onChange(event.target.value ? [event.target.value] : [])
					}
				/>
				{settingsHref && (
					<FieldDescription>
						{text("暂无来源配置。", "No sources are configured. ")}
						<a
							className="text-primary underline"
							href={settingsHref}
							target="_blank"
							rel="noreferrer"
						>
							{text("打开来源设置", "Open source settings")}
						</a>
					</FieldDescription>
				)}
			</>
		);
	const namesById = new Map(query.data.rows.map(({ id, name }) => [id, name]));
	const hasChineseExhibition = query.data.rows.some(
		({ name }) => name === "展会",
	);
	const options = query.data.rows.map((row) => {
		const parent = row.parentId ? namesById.get(row.parentId) : undefined;
		return {
			value: row.name,
			label:
				row.name === "Exhibition" && !hasChineseExhibition
					? text("展会", row.name)
					: row.name,
			nested: Boolean(parent),
			parentValue: parent,
			keywords: parent ? [parent, row.name] : [row.name],
		};
	});
	const missing = value.filter(
		(name) => !options.some((option) => option.value === name),
	);
	return (
		<>
			<FilterMultiSelect
				id={id}
				value={value}
				onChange={onChange}
				disabled={disabled}
				preserveOrder
				selectedLabels
				variant="field"
				options={[
					...options,
					...missing.map((name) => ({ value: name, label: name })),
				]}
				labels={{
					placeholder: text("请选择", "Select"),
					search: text("搜索来源", "Search sources"),
					empty: text("没有可选来源", "No sources available"),
					selected: text("已选", "Selected"),
					clear: text("清空", "Clear"),
					done: text("完成", "Done"),
				}}
			/>
			{!preserveCurrent && missing.length > 0 ? (
				<p className="text-sm text-destructive">
					{text(
						"请移除已不可用的来源后再保存。",
						"Remove unavailable sources before saving.",
					)}
				</p>
			) : null}
		</>
	);
}
