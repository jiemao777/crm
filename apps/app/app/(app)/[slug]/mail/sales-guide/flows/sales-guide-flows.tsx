"use client";

import {
	SALES_GUIDE_DEFAULT_FLOW,
	type SalesGuideFlow,
} from "@crm/db/mail-sales-guide";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Input } from "@crm/ui/components/input";
import { cn } from "@crm/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	ArrowDown,
	ArrowUp,
	GripVertical,
	Pencil,
	Plus,
	Trash2,
} from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/lib/trpc/client";

type Target = {
	kind: "flow" | "stage" | "step";
	id?: string;
	stageId?: string;
	name: string;
};
type Drag = { kind: "flow" | "stage" | "step"; id: string; stageId?: string };
function move<T extends { id: string }>(items: T[], from: string, to: string) {
	const next = [...items];
	const source = next.findIndex((item) => item.id === from);
	const target = next.findIndex((item) => item.id === to);
	const item = next[source];
	if (!item || target < 0) return next;
	next.splice(source, 1);
	next.splice(target, 0, item);
	return next;
}

export function SalesGuideFlows({ className }: { className?: string }) {
	const trpc = useTRPC();
	const query = useQuery(trpc.mailLibrary.guideConfiguration.queryOptions());
	if (query.isPending)
		return (
			<p role="status" className="p-6">
				正在加载销售流程…
			</p>
		);
	if (query.error)
		return (
			<div role="alert" className="p-6">
				<p>{query.error.message}</p>
				<Button onClick={() => void query.refetch()}>重试</Button>
			</div>
		);
	return <FlowManager configuration={query.data} className={className} />;
}

function FlowManager({
	configuration,
	className,
}: {
	configuration: {
		version: number;
		flows: SalesGuideFlow[];
		canManage: boolean;
	};
	className?: string;
}) {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const nameId = useId();
	const [selected, setSelected] = useState("standard");
	const [edit, setEdit] = useState<Target | null>(null);
	const [deleting, setDeleting] = useState<Target | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [drag, setDrag] = useState<Drag | null>(null);
	const save = useMutation(
		trpc.mailLibrary.saveGuideConfiguration.mutationOptions(),
	);
	const flow =
		configuration.flows.find((item) => item.id === selected) ??
		configuration.flows[0] ??
		SALES_GUIDE_DEFAULT_FLOW;
	const custom = configuration.flows.filter((item) => item.id !== "standard");
	const editable = configuration.canManage && flow.id !== "standard";
	async function persist(flows: SalesGuideFlow[]) {
		try {
			await save.mutateAsync({
				expectedVersion: configuration.version,
				flows: flows.filter((item) => item.id !== "standard"),
			});
			await Promise.all([
				cache.invalidateQueries({
					queryKey: trpc.mailLibrary.guideConfiguration.pathKey(),
				}),
				cache.invalidateQueries({
					queryKey: trpc.mailLibrary.salesGuide.pathKey(),
				}),
			]);
			setEdit(null);
			setDeleting(null);
			setError(null);
			toast.success("销售流程已保存");
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "保存失败");
		}
	}
	function changedFlow(next: SalesGuideFlow) {
		return configuration.flows.map((item) =>
			item.id === flow.id ? next : item,
		);
	}
	function reorder(
		kind: Drag["kind"],
		id: string,
		to: string,
		stageId?: string,
	) {
		if (save.isPending || id === to) return;
		if (kind === "flow") void persist(move(custom, id, to));
		else if (kind === "stage")
			void persist(changedFlow({ ...flow, stages: move(flow.stages, id, to) }));
		else
			void persist(
				changedFlow({
					...flow,
					stages: flow.stages.map((stage) =>
						stage.id === stageId
							? { ...stage, steps: move(stage.steps, id, to) }
							: stage,
					),
				}),
			);
		setDrag(null);
	}
	function controls(
		kind: Drag["kind"],
		id: string,
		items: { id: string; name: string }[],
		stageId?: string,
	) {
		const index = items.findIndex((item) => item.id === id);
		const previous = items[index - 1];
		const next = items[index + 1];
		return (
			<span className="inline-flex shrink-0">
				<Button
					size="icon-xs"
					variant="ghost"
					disabled={save.isPending || !previous}
					aria-label={`上移${kind === "flow" ? "流程" : kind === "stage" ? "阶段" : "环节"}${items[index]?.name}`}
					onClick={() => previous && reorder(kind, id, previous.id, stageId)}
				>
					<ArrowUp />
				</Button>
				<Button
					size="icon-xs"
					variant="ghost"
					disabled={save.isPending || !next}
					aria-label={`下移${kind === "flow" ? "流程" : kind === "stage" ? "阶段" : "环节"}${items[index]?.name}`}
					onClick={() => next && reorder(kind, id, next.id, stageId)}
				>
					<ArrowDown />
				</Button>
			</span>
		);
	}
	function startEdit(target: Target) {
		setError(null);
		setEdit(target);
	}
	async function submit() {
		if (!edit?.name.trim()) return;
		const item = { id: edit.id ?? crypto.randomUUID(), name: edit.name.trim() };
		let flows: SalesGuideFlow[];
		if (edit.kind === "flow")
			flows = edit.id
				? configuration.flows.map((entry) =>
						entry.id === edit.id ? { ...entry, name: item.name } : entry,
					)
				: [...configuration.flows, { ...item, stages: [] }];
		else if (edit.kind === "stage")
			flows = changedFlow({
				...flow,
				stages: edit.id
					? flow.stages.map((entry) =>
							entry.id === edit.id ? { ...entry, name: item.name } : entry,
						)
					: [...flow.stages, { ...item, steps: [] }],
			});
		else
			flows = changedFlow({
				...flow,
				stages: flow.stages.map((entry) =>
					entry.id === edit.stageId
						? {
								...entry,
								steps: edit.id
									? entry.steps.map((entryStep) =>
											entryStep.id === edit.id ? item : entryStep,
										)
									: [...entry.steps, item],
							}
						: entry,
				),
			});
		await persist(flows);
		if (edit.kind === "flow" && !edit.id) setSelected(item.id);
	}
	async function remove() {
		if (!deleting) return;
		const flows =
			deleting.kind === "flow"
				? configuration.flows.filter((item) => item.id !== deleting.id)
				: changedFlow({
						...flow,
						stages:
							deleting.kind === "stage"
								? flow.stages.filter((item) => item.id !== deleting.id)
								: flow.stages.map((stage) =>
										stage.id === deleting.stageId
											? {
													...stage,
													steps: stage.steps.filter(
														(step) => step.id !== deleting.id,
													),
												}
											: stage,
									),
					});
		await persist(flows);
	}
	return (
		<div
			className={cn("flex min-w-0 flex-col md:flex-row", className)}
			aria-busy={save.isPending}
		>
			<aside className="w-full shrink-0 border-r bg-muted/20 p-3 md:w-64">
				<div className="mb-3 flex items-center justify-between">
					<h2 className="font-medium">销售流程</h2>
					{configuration.canManage ? (
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label="新增销售流程"
							disabled={save.isPending}
							onClick={() => startEdit({ kind: "flow", name: "" })}
						>
							<Plus />
						</Button>
					) : null}
				</div>
				<ul className="space-y-2">
					{configuration.flows.map((item) => (
						<li
							key={item.id}
							data-flow-id={item.id}
							draggable={
								configuration.canManage &&
								item.id !== "standard" &&
								!save.isPending
							}
							onDragStart={(event) => {
								event.dataTransfer.setData("text/plain", item.id);
								setDrag({ kind: "flow", id: item.id });
							}}
							onDragOver={(event) => {
								if (drag?.kind === "flow" && item.id !== "standard")
									event.preventDefault();
							}}
							onDrop={(event) => {
								event.preventDefault();
								if (drag?.kind === "flow" && item.id !== "standard")
									reorder("flow", drag.id, item.id);
							}}
						>
							<div className="flex items-center">
								<Button
									className="min-w-0 flex-1 justify-start truncate"
									variant={item.id === flow.id ? "secondary" : "ghost"}
									aria-pressed={item.id === flow.id}
									onClick={() => setSelected(item.id)}
								>
									{item.id === "standard" ? (
										"默认 · "
									) : (
										<GripVertical className="size-3" />
									)}
									{item.name}
								</Button>
								{configuration.canManage && item.id !== "standard"
									? controls("flow", item.id, custom)
									: null}
							</div>
						</li>
					))}
				</ul>
				{!configuration.canManage ? (
					<p className="mt-5 text-xs text-muted-foreground">
						仅管理员可新增或修改流程。
					</p>
				) : (
					<p className="mt-5 text-xs text-muted-foreground">
						自定义流程可拖动排序，或使用上下移动按钮。
					</p>
				)}
			</aside>
			<section className="min-w-0 flex-1 p-4">
				<div className="mb-4 flex flex-wrap items-center justify-between gap-2">
					<div>
						<h2 className="font-semibold">{flow.name}</h2>
						{flow.id === "standard" ? (
							<p className="text-xs text-muted-foreground">
								标准流程作为默认参考。新增自定义流程以维护自己的阶段和环节。
							</p>
						) : null}
					</div>
					{editable ? (
						<div className="flex gap-2">
							<Button
								variant="outline"
								size="sm"
								disabled={save.isPending}
								onClick={() =>
									startEdit({ kind: "flow", id: flow.id, name: flow.name })
								}
							>
								编辑流程
							</Button>
							<Button
								variant="outline"
								size="sm"
								disabled={save.isPending}
								onClick={() => {
									setError(null);
									setDeleting({ kind: "flow", id: flow.id, name: flow.name });
								}}
							>
								删除流程
							</Button>
							<Button
								size="sm"
								disabled={save.isPending}
								onClick={() => startEdit({ kind: "stage", name: "" })}
							>
								<Plus />
								新增阶段
							</Button>
						</div>
					) : null}
				</div>
				{error && !edit && !deleting ? (
					<p role="alert" className="mb-4 text-destructive">
						{error}
					</p>
				) : null}
				{flow.stages.length ? (
					<section className="overflow-x-auto" aria-label="销售阶段与环节">
						<div className="flex min-w-max gap-2">
							{flow.stages.map((stage) => (
								<fieldset
									key={stage.id}
									data-stage-id={stage.id}
									aria-label={stage.name}
									className="w-60 min-w-0 shrink-0 border bg-muted/10"
									draggable={editable && !save.isPending}
									onDragStart={(event) => {
										event.dataTransfer.setData("text/plain", stage.id);
										setDrag({ kind: "stage", id: stage.id });
									}}
									onDragOver={(event) => {
										if (drag?.kind === "stage") event.preventDefault();
									}}
									onDrop={(event) => {
										if (drag?.kind === "stage") {
											event.preventDefault();
											reorder("stage", drag.id, stage.id);
										}
									}}
								>
									<div className="flex items-center justify-between bg-primary p-2 text-primary-foreground">
										<h3 className="min-w-0 flex-1 truncate">{stage.name}</h3>
										{editable ? controls("stage", stage.id, flow.stages) : null}
									</div>
									{editable ? (
										<div className="flex justify-end border-b p-1">
											<Button
												variant="ghost"
												size="icon-xs"
												aria-label={`编辑阶段${stage.name}`}
												onClick={() =>
													startEdit({
														kind: "stage",
														id: stage.id,
														name: stage.name,
													})
												}
											>
												<Pencil />
											</Button>
											<Button
												variant="ghost"
												size="icon-xs"
												aria-label={`删除阶段${stage.name}`}
												onClick={() => {
													setError(null);
													setDeleting({
														kind: "stage",
														id: stage.id,
														name: stage.name,
													});
												}}
											>
												<Trash2 />
											</Button>
										</div>
									) : null}
									<ul className="space-y-2 p-2">
										{stage.steps.map((step) => (
											<li
												key={step.id}
												data-step-id={step.id}
												className="rounded border bg-card p-3"
												draggable={editable && !save.isPending}
												onDragStart={(event) => {
													event.stopPropagation();
													event.dataTransfer.setData("text/plain", step.id);
													setDrag({
														kind: "step",
														id: step.id,
														stageId: stage.id,
													});
												}}
												onDragOver={(event) => {
													if (
														drag?.kind === "step" &&
														drag.stageId === stage.id
													)
														event.preventDefault();
												}}
												onDrop={(event) => {
													event.stopPropagation();
													if (
														drag?.kind === "step" &&
														drag.stageId === stage.id
													) {
														event.preventDefault();
														reorder("step", drag.id, step.id, stage.id);
													}
												}}
											>
												<div className="flex items-center justify-between gap-2">
													<span className="break-all">{step.name}</span>
													{editable
														? controls("step", step.id, stage.steps, stage.id)
														: null}
												</div>
												{editable ? (
													<div className="mt-2 flex justify-end">
														<Button
															size="icon-xs"
															variant="ghost"
															aria-label={`编辑环节${step.name}`}
															onClick={() =>
																startEdit({
																	kind: "step",
																	id: step.id,
																	stageId: stage.id,
																	name: step.name,
																})
															}
														>
															<Pencil />
														</Button>
														<Button
															size="icon-xs"
															variant="ghost"
															aria-label={`删除环节${step.name}`}
															onClick={() => {
																setError(null);
																setDeleting({
																	kind: "step",
																	id: step.id,
																	stageId: stage.id,
																	name: step.name,
																});
															}}
														>
															<Trash2 />
														</Button>
													</div>
												) : null}
											</li>
										))}
									</ul>
									{editable ? (
										<Button
											className="m-2"
											variant="ghost"
											size="sm"
											disabled={save.isPending}
											onClick={() =>
												startEdit({ kind: "step", stageId: stage.id, name: "" })
											}
										>
											<Plus />
											新增环节
										</Button>
									) : null}
									{!stage.steps.length ? (
										<p className="p-3 text-xs text-muted-foreground">
											暂无环节
										</p>
									) : null}
								</fieldset>
							))}
						</div>
					</section>
				) : (
					<p className="py-16 text-center text-muted-foreground">
						暂无阶段，请点击“新增阶段”开始配置。
					</p>
				)}
			</section>
			<Dialog
				open={!!edit}
				onOpenChange={(open) => {
					if (!open && !save.isPending) setEdit(null);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{edit?.id ? "编辑" : "新增"}
							{edit?.kind === "flow"
								? "销售流程"
								: edit?.kind === "stage"
									? "阶段"
									: "环节"}
						</DialogTitle>
					</DialogHeader>
					<form
						className="grid gap-4"
						onSubmit={(event) => {
							event.preventDefault();
							void submit();
						}}
					>
						<label className="grid gap-2" htmlFor={nameId}>
							名称
							<Input
								id={nameId}
								required
								maxLength={50}
								value={edit?.name ?? ""}
								onChange={(event) =>
									setEdit(edit ? { ...edit, name: event.target.value } : null)
								}
							/>
						</label>
						<p className="text-xs text-muted-foreground">
							最多 50 字，同级名称不能重复。改名和排序保留已有资料关联。
						</p>
						{error ? (
							<p role="alert" className="text-destructive">
								{error}
							</p>
						) : null}
						<DialogFooter>
							<Button
								type="button"
								variant="outline"
								disabled={save.isPending}
								onClick={() => setEdit(null)}
							>
								取消
							</Button>
							<Button type="submit" disabled={save.isPending}>
								保存
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
			<Dialog
				open={!!deleting}
				onOpenChange={(open) => {
					if (!open && !save.isPending) setDeleting(null);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							删除
							{deleting?.kind === "flow"
								? "流程"
								: deleting?.kind === "stage"
									? "阶段"
									: "环节"}
						</DialogTitle>
					</DialogHeader>
					<p>
						确定删除“{deleting?.name}”？
						{deleting?.kind !== "step" ? "其下级阶段或环节也会移除。" : ""}
					</p>
					<p className="text-sm text-muted-foreground">
						关联的话术、文档和建议会保留；移除这些环节的关联后，可在资料列表中重新关联。
					</p>
					{error ? (
						<p role="alert" className="text-destructive">
							{error}
						</p>
					) : null}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={save.isPending}
							onClick={() => setDeleting(null)}
						>
							取消
						</Button>
						<Button disabled={save.isPending} onClick={() => void remove()}>
							确认删除
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
