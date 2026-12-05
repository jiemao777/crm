"use client";

import Settings from "@carbon/icons-react/es/Settings";
import { isCustomerContinent } from "@crm/db/customer-continents";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	CustomerCriteriaEditor,
	type CustomerCriteriaValue,
} from "@crm/ui/components/customer-criteria-editor";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { Input } from "@crm/ui/components/input";
import { Label } from "@crm/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useQueryStates } from "nuqs";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { companiesSearchParams } from "./companies-search-params";

type Segment = RouterOutputs["companies"]["segments"][number];

export function CustomerSegments({ icon = false }: { icon?: boolean }) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [editing, setEditing] = useState<Segment | null>(null);
	const [criteriaDraft, setCriteriaDraft] = useState<
		CustomerCriteriaValue | null | undefined
	>(undefined);
	const [error, setError] = useState<string | null>(null);
	const [state, setState] = useQueryStates(companiesSearchParams.parsers);
	const segments = useQuery({
		...trpc.companies.segments.queryOptions(),
		enabled: open,
	});
	const refresh = () =>
		client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
	const save = useMutation(
		trpc.companies.saveSegment.mutationOptions({ onSuccess: refresh }),
	);
	const remove = useMutation(
		trpc.companies.deleteSegment.mutationOptions({ onSuccess: refresh }),
	);
	const busy =
		save.isPending ||
		remove.isPending ||
		segments.isFetching ||
		!segments.isSuccess;
	const activeSegment = segments.data?.find(
		(segment) => segment.id === state.segment,
	);
	const currentFiltersUnavailable =
		state.view !== "all" || (state.segment !== "all" && !activeSegment);
	const storedCriteria = editing
		? editing.filters.criteria
		: activeSegment?.filters.criteria;
	const criteria =
		criteriaDraft === undefined ? storedCriteria : (criteriaDraft ?? undefined);
	const currentFilters: RouterInputs["companies"]["saveSegment"]["filters"] = {
		q: state.q,
		scope:
			state.scope === "mine"
				? "mine"
				: state.scope === "followed"
					? "followed"
					: "all",
		owner: state.owner,
		industry: state.industry,
		country: state.country,
		continent: isCustomerContinent(state.continent) ? state.continent : "all",
		contactWindow: state.contactWindow === "last7days" ? "last7days" : "all",
		customerType: state.customerType,
		businessType: state.businessType,
		customerStage: state.customerStage,
		enrichment: state.enrichment,
		source: state.source,
		leadSource: state.leadSource,
		group: state.group,
		tag: state.tag,
		criteria: activeSegment?.filters.criteria,
	};
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger asChild>
				<Button
					variant={icon ? "ghost" : "outline"}
					size={icon ? "icon-sm" : "sm"}
					aria-label={zh ? localizeUiText(language, "我的客群") : "My segments"}
				>
					{icon ? (
						<Settings />
					) : zh ? (
						localizeUiText(language, "我的客群")
					) : (
						"My segments"
					)}
				</Button>
			</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>
						{zh ? localizeUiText(language, "我的客群") : "My segments"}
					</DialogTitle>
				</DialogHeader>
				{segments.isSuccess && currentFiltersUnavailable && (
					<p role="alert">
						{zh
							? localizeUiText(
									language,
									"请返回普通客户列表后保存筛选；动态监控和公海预警不能保存为静态筛选。",
								)
							: "Return to the regular customer list to save filters. Dynamic monitoring and pool forecasts cannot be saved as static filters."}
					</p>
				)}
				{state.segment !== "all" && (
					<Button
						variant="outline"
						disabled={save.isPending || remove.isPending}
						onClick={() => void setState({ segment: "all", page: 1 })}
					>
						{zh
							? localizeUiText(language, "退出当前客群")
							: "Leave current segment"}
					</Button>
				)}
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						if (busy || (!editing && currentFiltersUnavailable)) return;
						setError(null);
						try {
							await save.mutateAsync({
								id: editing?.id,
								version: editing?.version,
								name,
								filters: { ...(editing?.filters ?? currentFilters), criteria },
							});
							setName("");
							setEditing(null);
							setCriteriaDraft(undefined);
						} catch (failure) {
							setError(
								failure instanceof Error ? failure.message : String(failure),
							);
						}
					}}
				>
					<Label htmlFor="customer-segment-name">
						{zh ? localizeUiText(language, "客群名称") : "Segment name"}
					</Label>
					<Input
						id="customer-segment-name"
						value={name}
						maxLength={32}
						required
						disabled={busy}
						onChange={(event) => setName(event.target.value)}
					/>
					{criteria ? (
						<>
							<CustomerCriteriaEditor
								value={criteria}
								onChange={setCriteriaDraft}
								disabled={busy}
								fields={[
									"country",
									"industry",
									"leadSource",
									"timezone",
									"website",
									"phone",
									"description",
									"customerLevel",
									"productInterest",
								].map((value, index) => ({
									value,
									label: zh
										? ([
												localizeUiText(language, "国家地区"),
												localizeUiText(language, "行业"),
												localizeUiText(language, "客户来源"),
												localizeUiText(language, "时区"),
												localizeUiText(language, "公司网址"),
												localizeUiText(language, "电话"),
												localizeUiText(language, "公司备注"),
												localizeUiText(language, "客户等级"),
												localizeUiText(language, "产品兴趣"),
											][index] ?? value)
										: value,
								}))}
								labels={{
									and: zh
										? localizeUiText(language, "满足全部条件（且）")
										: "All conditions",
									or: zh
										? localizeUiText(language, "满足任一条件（或）")
										: "Any condition",
									empty: zh ? localizeUiText(language, "为空") : "Null",
									present: zh ? localizeUiText(language, "不为空") : "Not null",
									condition: zh
										? localizeUiText(language, "添加条件")
										: "Add condition",
									group: zh
										? localizeUiText(language, "添加条件组")
										: "Add group",
									remove: zh
										? localizeUiText(language, "移除条件")
										: "Remove condition",
								}}
							/>
							<Button
								type="button"
								variant="ghost"
								disabled={busy}
								onClick={() => setCriteriaDraft(null)}
							>
								{zh
									? localizeUiText(language, "移除条件树")
									: "Remove criteria"}
							</Button>
						</>
					) : (
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={() =>
								setCriteriaDraft({
									kind: "group",
									conjunction: "and",
									children: [
										{
											kind: "condition",
											field: "country",
											operator: "is_null",
										},
									],
								})
							}
						>
							{zh ? localizeUiText(language, "添加条件规则") : "Add criteria"}
						</Button>
					)}
					<Button
						type="submit"
						disabled={
							busy || !name.trim() || (!editing && currentFiltersUnavailable)
						}
					>
						{editing
							? zh
								? localizeUiText(language, "保存客群")
								: "Save segment"
							: zh
								? localizeUiText(language, "保存当前筛选")
								: "Save current filters"}
					</Button>
					{editing && (
						<Button
							type="button"
							variant="ghost"
							disabled={busy}
							onClick={() => {
								setEditing(null);
								setCriteriaDraft(undefined);
								setName("");
							}}
						>
							{zh ? localizeUiText(language, "取消编辑") : "Cancel edit"}
						</Button>
					)}
				</form>
				{error && <p role="alert">{error}</p>}
				{segments.isError ? (
					<>
						<p role="alert">{segments.error.message}</p>
						<Button variant="outline" onClick={() => void segments.refetch()}>
							{zh ? localizeUiText(language, "重试") : "Retry"}
						</Button>
					</>
				) : segments.isPending ? (
					<p>{zh ? localizeUiText(language, "加载中…") : "Loading…"}</p>
				) : !segments.data?.length ? (
					<p>
						{zh
							? localizeUiText(language, "还没有保存客群")
							: "No saved segments"}
					</p>
				) : (
					segments.data.map((segment) => (
						<div key={segment.id}>
							<Button
								variant="ghost"
								disabled={busy}
								onClick={async () => {
									const { criteria: _criteria, ...filters } = segment.filters;
									await setState({ ...filters, segment: segment.id, page: 1 });
									setOpen(false);
								}}
							>
								{segment.name}
							</Button>
							{segment.kind === "AI" ? (
								<Badge variant="secondary">
									{zh ? localizeUiText(language, "AI 客群") : "AI segment"}
								</Badge>
							) : null}
							{segment.note ? (
								<p className="text-muted-foreground text-sm">{segment.note}</p>
							) : null}
							<Button
								variant="outline"
								size="sm"
								disabled={busy}
								onClick={() => {
									setEditing(segment);
									setCriteriaDraft(undefined);
									setName(segment.name);
									setError(null);
								}}
							>
								{zh ? localizeUiText(language, "编辑") : "Edit"}
							</Button>
							<Button
								variant="outline"
								size="sm"
								disabled={busy || currentFiltersUnavailable}
								onClick={async () => {
									if (busy || currentFiltersUnavailable) return;
									setError(null);
									try {
										await save.mutateAsync({
											id: segment.id,
											version: segment.version,
											name: segment.name,
											filters: currentFilters,
										});
										setEditing(null);
										setCriteriaDraft(undefined);
										setName("");
									} catch (failure) {
										setError(
											failure instanceof Error
												? failure.message
												: String(failure),
										);
									}
								}}
							>
								{zh
									? localizeUiText(language, "替换为当前筛选")
									: "Use current filters"}
							</Button>
							<Button
								variant="ghost"
								size="sm"
								disabled={busy}
								onClick={async () => {
									setError(null);
									try {
										await remove.mutateAsync({
											id: segment.id,
											version: segment.version,
										});
										if (editing?.id === segment.id) {
											setEditing(null);
											setCriteriaDraft(undefined);
											setName("");
										}
									} catch (failure) {
										setError(
											failure instanceof Error
												? failure.message
												: String(failure),
										);
									}
								}}
							>
								{zh ? localizeUiText(language, "删除客群") : "Delete segment"}
							</Button>
						</div>
					))
				)}
			</DialogContent>
		</Dialog>
	);
}
