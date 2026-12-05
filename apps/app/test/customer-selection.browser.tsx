import { Button } from "@crm/ui/components/button";
import { CustomerCrossPageSelection } from "@crm/ui/components/customer-cross-page-selection";
import { DataTable } from "@crm/ui/components/data-table";
import type { TableQueryState } from "@crm/ui/lib/table-query";
import { NuqsAdapter } from "nuqs/adapters/react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
	customerSelectionIds,
	customerSelectionKey,
} from "../lib/customer-selection";

function Fixture() {
	const [page, setPage] = useState(1);
	const [scope, setScope] = useState("mine");
	const [sort, setSort] = useState("");
	const [dir, setDir] = useState<"asc" | "desc">("asc");
	const [country, setCountry] = useState("all");
	const [region, setRegion] = useState("all");
	const [tabValue, setTabValue] = useState("all");
	const [selection, setSelection] = useState<{
		key: string;
		ids: string[];
		all?: boolean;
	} | null>(null);
	const key = customerSelectionKey({ page, scope, sort, dir, country });
	if (selection && selection.key !== key) setSelection(null);
	const ids = customerSelectionIds(selection, key);
	const [opened, setOpened] = useState(0);
	const [disabled, setDisabled] = useState(false);
	const [failure, setFailure] = useState(false);
	const complete = [
		{ id: "a", name: "客户 A", country: "US" },
		{ id: "b", name: "客户 B", country: "CN" },
		{ id: "c", name: "客户 C", country: "US" },
		{ id: "d", name: "客户 D", country: "CN" },
	].filter((row) => country === "all" || row.country === country);
	if (sort)
		complete.sort(
			(left, right) =>
				left.name.localeCompare(right.name) * (dir === "asc" ? 1 : -1),
		);
	const rows = complete.slice((page - 1) * 2, page * 2);
	const pageIds = rows.map((row) => row.id);
	const query: TableQueryState = {
		sort,
		dir,
		page,
		pageSize: 2,
		tab: tabValue,
		filters: { country, region },
		toggleSort: (id) => {
			setSort(id);
			setDir(sort === id && dir === "asc" ? "desc" : "asc");
			setPage(1);
		},
		setSort: (id) => {
			setSort(id);
			setPage(1);
		},
		setDir: (value) => {
			setDir(value);
			setPage(1);
		},
		setPage,
		setTab: setTabValue,
		setFilter: (id, value) => {
			if (id === "region") setRegion(value);
			else setCountry(value);
			setPage(1);
		},
	};
	return (
		<>
			<Button onClick={() => setFailure(!failure)}>
				{failure ? "恢复查询" : "模拟查询失败"}
			</Button>
			<Button onClick={() => setDisabled(!disabled)}>
				{disabled ? "允许选择" : "禁止选择"}
			</Button>
			<Button onClick={() => setPage(page === 1 ? 2 : 1)}>切换分页</Button>
			<Button onClick={() => setScope(scope === "mine" ? "all" : "mine")}>
				切换范围
			</Button>
			<CustomerCrossPageSelection
				key={key}
				language="zh"
				active={selection?.all === true}
				available={pageIds.every((id) => ids.includes(id))}
				disabled={disabled}
				onCancelAll={() => setSelection({ key, ids: pageIds })}
				onSelectAll={async () => {
					if (failure) throw new Error("模拟跨页查询失败");
					setSelection({ key, ids: complete.map((row) => row.id), all: true });
				}}
			/>
			<DataTable
				query={query}
				rows={rows}
				total={complete.length}
				columns={[
					{
						id: "name",
						header: "客户名称",
						sortable: true,
						hideable: false,
						cell: (row) => row.name,
					},
					{ id: "country", header: "国家地区", cell: (row) => row.country },
				]}
				facets={[
					{
						id: "country",
						label: "国家筛选",
						options: [
							{ value: "US", label: "美国" },
							{ value: "CN", label: "中国" },
						],
					},
					{
						id: "region",
						label: "地区筛选",
						options: [
							{ value: "APAC", label: "亚太" },
							{ value: "EU", label: "欧洲" },
						],
					},
				]}
				tabs={{
					id: "scope",
					allLabel: "全部客户",
					options: [
						{ value: "mine", label: "我的客户" },
						{ value: "team", label: "团队客户" },
					],
				}}
				labels={{
					columns: "列设置",
					toggleColumns: "显示列",
					sort: "排序",
					ascending: "升序",
					descending: "降序",
					clearFilters: "清除筛选",
				}}
				getRowId={(row) => row.id}
				onRowClick={() => setOpened((value) => value + 1)}
				selection={{
					ids,
					onChange: (ids) => setSelection({ key, ids }),
					disabled,
					label: "选择客户",
					allLabel: "选择本页客户",
				}}
			/>
			<div
				id="pinned-table"
				style={{ width: 520, border: "1px solid #ddd", marginTop: 16 }}
			>
				<DataTable
					density="customer"
					query={{ ...query, pageSize: 20 }}
					rows={complete}
					total={complete.length}
					columns={[
						{
							id: "name",
							header: "客户名称",
							pinned: "left",
							widthPixels: 180,
							cell: (row) => row.name,
						},
						...Array.from({ length: 6 }, (_, index) => ({
							id: `extra-${index}`,
							header: `扩展列 ${index + 1}`,
							widthPixels: 160,
							cell: () => `值 ${index + 1}`,
						})),
					]}
					labels={{
						columns: "列设置",
						toggleColumns: "显示列",
						sort: "排序",
						ascending: "升序",
						descending: "降序",
					}}
					getRowId={(row) => row.id}
					selection={{
						ids,
						onChange: (ids) => setSelection({ key, ids }),
						disabled,
						label: "选择客户",
						allLabel: "选择本页客户",
					}}
					rowActions={{ label: "操作", render: () => "编辑" }}
				/>
			</div>
			<pre>
				{JSON.stringify({
					ids,
					opened,
					disabled,
					page,
					scope,
					sort,
					dir,
					country,
					region,
					tab: tabValue,
				})}
			</pre>
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(
	<NuqsAdapter>
		<Fixture />
	</NuqsAdapter>,
);
