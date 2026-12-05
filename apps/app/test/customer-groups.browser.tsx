import {
	CUSTOMER_CONTINENT_LABELS,
	CUSTOMER_CONTINENTS,
} from "@crm/db/customer-continents";
import { Button } from "@crm/ui/components/button";
import { CustomerRecordPanel } from "@crm/ui/components/customer-record-panel";
import { CustomerWorkspace as SharedCustomerWorkspace } from "@crm/ui/components/customer-workspace";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { NuqsAdapter } from "nuqs/adapters/react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { companiesSearchParams } from "../app/(app)/[slug]/companies/companies-search-params";
import { CustomerPoolDetail } from "../app/(app)/[slug]/companies/public/[companyId]/customer-pool-detail";
import { CustomerPoolTable } from "../app/(app)/[slug]/companies/public/customer-pool-table";
import { CustomerGroupSettings } from "../app/(app)/[slug]/companies/settings/customer-group-settings";
import {
	CustomerPoolMemberPicker,
	type PoolMemberSelection,
} from "../app/(app)/[slug]/companies/settings/customer-pool-member-picker";
import { CustomerPoolReasons } from "../app/(app)/[slug]/companies/settings/customer-pool-reasons";
import { CustomerTagSettings } from "../app/(app)/[slug]/companies/settings/customer-tag-settings";
import { CustomerBusiness } from "../components/crm/customer-business";
import { CustomerCommunicationReport } from "../components/crm/customer-communication-report";
import { CustomerDocuments } from "../components/crm/customer-documents";
import { CustomerGroupEditor } from "../components/crm/customer-group-editor";
import { CustomerGroupMove } from "../components/crm/customer-group-move";
import { CustomerMergeDialog } from "../components/crm/customer-merge-dialog";
import { CustomerOperationHistory } from "../components/crm/customer-operation-history";
import { CustomerProfileEditor } from "../components/crm/customer-profile-editor";
import { CustomerSalesAnalytics } from "../components/crm/customer-sales-analytics";
import { CustomerTagEditor } from "../components/crm/customer-tag-editor";
import { CustomerTips } from "../components/crm/customer-tips";
import { CustomerPoolRelease } from "../components/crm/record-sheet/customer-pool-release";
import { useTableQuery } from "../components/data-table/use-table-query";
import { customerCommunicationReportRange } from "../lib/customer-communication-report";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";
import { useAccess, useRecordAccess } from "../lib/use-access";

function ContinentFilterFixture() {
	const { query, input } = useTableQuery(companiesSearchParams);
	return (
		<SharedCustomerWorkspace
			title="客群列表"
			navigation={null}
			allLabel="全部"
			collapseLabel="收起"
			expandLabel="展开"
			onSelect={query.setFilter}
			groups={[
				{
					id: "continent",
					label: "国家地区（洲）",
					value: input.continent,
					options: CUSTOMER_CONTINENTS.map((value) => ({
						value,
						label: CUSTOMER_CONTINENT_LABELS[value].zh,
						count: value === "ASIA" ? 2 : value === "EUROPE" ? 1 : 0,
					})),
				},
				{
					id: "country",
					label: "国家地区",
					value: input.country,
					options: [
						{ value: "中国", label: "中国", count: 1 },
						{ value: "俄罗斯", label: "俄罗斯", count: 1 },
					],
				},
			]}
		>
			<p>
				筛选状态：{input.continent} / {input.country}
			</p>
			<p>第 {query.page} 页</p>
			<Button onClick={() => query.setPage(query.page + 1)}>下一页</Button>
		</SharedCustomerWorkspace>
	);
}

function AccessStatusFixture() {
	const access = useAccess();
	const record = useRecordAccess("company", "fixture-company");
	const trpc = useTRPC();
	const client = useQueryClient();
	const failure = async (failed: boolean) => {
		await fetch("/fixture/access-failure", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ failed }),
		});
		await client.invalidateQueries({ queryKey: trpc.access.pathKey() });
	};
	return (
		<>
			<Button onClick={() => void failure(true)}>模拟权限读取失败</Button>
			<Button onClick={() => void failure(false)}>恢复权限读取</Button>
			<Button disabled={!access.can("company", "update")}>
				客户更新权限操作
			</Button>
			<Button disabled={!record.can("release")}>客户记录移入操作</Button>
			<p>{access.permission ? "当前授权可用" : "当前授权不可用"}</p>
			<p>{access.reason}</p>
			<p>{record.reason}</p>
		</>
	);
}

function Fixture() {
	const trpc = useTRPC();
	const client = useQueryClient();
	const documentFailure = async (failed: boolean) => {
		await fetch("/fixture/document-failure", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ failed }),
		});
		await client.invalidateQueries({
			queryKey: trpc.companies.documentList.pathKey(),
		});
	};
	const [movePending, setMovePending] = useState(false);
	const [moveComplete, setMoveComplete] = useState(false);
	const company = useQuery(
		trpc.companies.byId.queryOptions({ id: "fixture-company" }),
	);
	const role = async (value: string) => {
		await fetch("/fixture/role", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ role: value }),
		});
		await client.invalidateQueries();
	};
	const permissionControls = (
		<nav aria-label="隔离权限控制">
			{[
				["admin", "恢复权限"],
				["no-company", "撤销客户"],
				["no-mail", "撤销邮件"],
				["no-contact", "撤销联系人"],
				["viewer", "撤销编辑"],
			].map(([value, label]) => (
				<button type="button" key={value} onClick={() => void role(value!)}>
					{label}
				</button>
			))}
		</nav>
	);
	if (window.location.pathname === "/customer-merge")
		return (
			<>
				<p>隔离合并测试 · 不连接业务数据库</p>
				{permissionControls}
				<CustomerMergeDialog
					company={{ id: "fixture-company", name: "隔离保留客户" }}
				/>
			</>
		);
	if (window.location.pathname === "/customer-edit")
		return (
			<>
				<p>隔离编辑测试 · 不连接业务数据库</p>
				{permissionControls}
				{company.data ? <CustomerProfileEditor company={company.data} /> : null}
			</>
		);
	if (window.location.pathname === "/customer-tips")
		return (
			<>
				<p>隔离Tips测试 · 不连接业务数据库</p>
				{permissionControls}
				<div style={{ width: "min(600px, 100%)", padding: 16 }}>
					<CustomerTips companyId="fixture-company" />
				</div>
			</>
		);
	if (window.location.pathname === "/access-status")
		return <AccessStatusFixture />;
	if (window.location.pathname === "/customer-business")
		return (
			<>
				<p role="status">隔离订单测试 · 不连接业务数据库</p>
				{permissionControls}
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						width: "min(600px, 100%)",
						height: "90vh",
					}}
				>
					<CustomerRecordPanel kind="business">
						<CustomerBusiness
							companyId="isolated-company"
							deals={[{ id: "isolated-deal", name: "隔离测试商机" }]}
						/>
					</CustomerRecordPanel>
				</div>
			</>
		);
	if (window.location.pathname === "/private-history")
		return (
			<>
				<p role="status">隔离测试数据 · 不连接业务数据库</p>
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						width: "min(600px, 100%)",
						height: "90vh",
					}}
				>
					<CustomerRecordPanel kind="history">
						<CustomerOperationHistory companyId="fixture-company" />
					</CustomerRecordPanel>
				</div>
			</>
		);
	if (window.location.pathname === "/sales-analytics")
		return (
			<CustomerSalesAnalytics
				companyId="fixture-company"
				reportPath="/communication-report"
			/>
		);
	if (window.location.pathname === "/communication-report") {
		const range = customerCommunicationReportRange.safeParse(
			Object.fromEntries(new URLSearchParams(window.location.search)),
		);
		return range.success ? (
			<CustomerCommunicationReport
				companyId="fixture-company"
				range={range.data}
			/>
		) : (
			<p>无效报表参数</p>
		);
	}
	if (window.location.pathname === "/documents")
		return (
			<>
				<AccessStatusFixture />
				<Button onClick={() => void documentFailure(true)}>
					模拟文档读取失败
				</Button>
				<Button onClick={() => void documentFailure(false)}>
					恢复文档读取
				</Button>
				<CustomerDocuments companyId="fixture-company" />
			</>
		);
	if (
		window.location.pathname === "/pool-detail" ||
		window.location.pathname.startsWith("/ingcho/companies/public/")
	)
		return (
			<>
				<Button onClick={() => role("admin")}>测试管理员</Button>
				<Button onClick={() => role("viewer")}>测试只读</Button>
				<CustomerPoolDetail
					companyId={
						window.location.pathname === "/pool-detail"
							? "pool-1"
							: decodeURIComponent(
									window.location.pathname.split("/").at(-1) ?? "",
								)
					}
					workspaceSlug="ingcho"
				/>
			</>
		);
	if (
		window.location.pathname === "/pool-list" ||
		window.location.pathname === "/ingcho/companies/public"
	)
		return (
			<>
				<Button onClick={() => role("admin")}>测试管理员</Button>
				<Button onClick={() => role("viewer")}>测试只读</Button>
				<CustomerPoolTable workspaceSlug="ingcho" />
			</>
		);
	if (window.location.pathname === "/member-picker")
		return <MemberPickerFixture read disabled={false} />;
	if (window.location.pathname === "/member-picker-readonly")
		return <MemberPickerFixture read={false} disabled={false} />;
	if (window.location.pathname === "/pool-reasons")
		return (
			<>
				<p role="status">隔离测试数据 · 不连接业务数据库</p>
				<CustomerPoolReasons read manage />
			</>
		);
	if (window.location.pathname === "/group-move")
		return (
			<>
				<Button onClick={() => role("admin")}>测试管理员</Button>
				<Button onClick={() => role("viewer")}>测试只读</Button>
				<CustomerGroupMove
					companyIds={["fixture-company", "fixture-company-two"]}
					disabled={movePending}
					onPendingChange={setMovePending}
					onComplete={() => setMoveComplete(true)}
				/>
				<p>{movePending ? "批量移动处理中" : "批量移动空闲"}</p>
				{moveComplete ? <p>批量移动已完成</p> : null}
			</>
		);
	return (
		<>
			<Button onClick={() => role("admin")}>测试管理员</Button>
			<Button onClick={() => role("viewer")}>测试只读</Button>
			<Button onClick={() => role("sales")}>测试销售</Button>
			{window.location.pathname === "/pool-release" ? (
				<CustomerPoolRelease companyId="fixture-company" />
			) : null}
			<CustomerGroupSettings />
			<CustomerTagSettings />
			{company.data && (
				<CustomerGroupEditor
					companyId="fixture-company"
					groups={company.data.groups}
				/>
			)}
			{company.data && (
				<CustomerTagEditor
					companyId="fixture-company"
					tags={company.data.tags}
				/>
			)}
		</>
	);
}

function MemberPickerFixture({
	read,
	disabled,
}: {
	read: boolean;
	disabled: boolean;
}) {
	const [members, setMembers] = useState<PoolMemberSelection[]>([]);
	return (
		<>
			<p role="status">隔离测试数据 · 不连接业务数据库</p>
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					width: "min(560px, 100%)",
				}}
			>
				<CustomerPoolMemberPicker
					value={members}
					onChange={setMembers}
					disabled={disabled}
					read={read}
				/>
			</div>
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
createRoot(root).render(
	<LanguageProvider
		initialLanguage={root.dataset.language === "en" ? "en" : "zh"}
	>
		<TRPCReactProvider>
			<AppRouterContext.Provider
				value={{
					back: () => history.back(),
					forward: () => history.forward(),
					refresh: () => location.reload(),
					push: (href) => location.assign(href),
					replace: (href) => location.replace(href),
					prefetch: async () => {},
				}}
			>
				<PathParamsContext.Provider value={{ slug: "isolated" }}>
					<NuqsAdapter>
						{window.location.pathname === "/continent-filter" ? (
							<ContinentFilterFixture />
						) : (
							<Fixture />
						)}
					</NuqsAdapter>
				</PathParamsContext.Provider>
			</AppRouterContext.Provider>
		</TRPCReactProvider>
	</LanguageProvider>,
);
