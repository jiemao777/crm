"use client";

import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";

type Order = NonNullable<RouterOutputs["deals"]["order"]>;
type Step = Order["milestones"][number];
type Person = { id: string; name: string };

const approvalLabels = {
	DRAFT: "待提交审核",
	SUBMITTED: "待审核",
	APPROVED: "审核通过",
	REJECTED: "已驳回",
};
const stepLabels = {
	PENDING: "未开始",
	IN_PROGRESS: "进行中",
	COMPLETED: "已完成",
	CANCELLED: "已取消",
};

export function canOperateSalesOrder(
	order: Pick<Order, "legacySource" | "status" | "approvalState">,
) {
	return (
		!order.legacySource &&
		order.status !== "CANCELLED" &&
		(order.approvalState === "APPROVED" ||
			(order.approvalState == null && order.status !== "DRAFT"))
	);
}

export function SalesApproval({
	order,
	onChanged,
}: {
	order: Order;
	onChanged: () => void;
}) {
	const trpc = useTRPC();
	const [approver, setApprover] = useState("");
	const [fallback, setFallback] = useState("");
	const [comment, setComment] = useState("");
	const options = useQuery({
		...trpc.deals.salesApprovers.queryOptions(),
		enabled: order.canSubmit,
	});
	const handleError = (error: { message: string }) =>
		toast.error(error.message);
	const submit = useMutation(
		trpc.deals.submitSalesOrder.mutationOptions({
			onSuccess: onChanged,
			onError: handleError,
		}),
	);
	const review = useMutation(
		trpc.deals.reviewSalesOrder.mutationOptions({
			onSuccess: onChanged,
			onError: handleError,
		}),
	);
	const state = order.approvalState;
	return (
		<div className="space-y-3">
			{state ? <Badge variant="outline">{approvalLabels[state]}</Badge> : null}
			{order.canSubmit && (
				<FieldGroup className="gap-3">
					<Field>
						<FieldLabel htmlFor="sales-approver">审核人</FieldLabel>
						<select
							id="sales-approver"
							className="h-8 rounded-md border bg-background px-2 text-sm"
							value={approver}
							onChange={(event) => {
								setApprover(event.target.value);
								if (fallback === event.target.value) setFallback("");
							}}
						>
							<option value="">选择审核人</option>
							{options.data?.map((person) => (
								<option key={person.id} value={person.id}>
									{person.name}
								</option>
							))}
						</select>
						{options.data?.length === 0 ? (
							<p className="text-muted-foreground text-sm">
								当前没有其他获授权的销售合同审核人。
							</p>
						) : null}
					</Field>
					<Field>
						<FieldLabel htmlFor="sales-fallback">备用审核人</FieldLabel>
						<select
							id="sales-fallback"
							className="h-8 rounded-md border bg-background px-2 text-sm"
							value={fallback}
							onChange={(event) => setFallback(event.target.value)}
						>
							<option value="">不指定</option>
							{options.data
								?.filter((person) => person.id !== approver)
								.map((person) => (
									<option key={person.id} value={person.id}>
										{person.name}
									</option>
								))}
						</select>
					</Field>
					<Field>
						<FieldLabel htmlFor="sales-submit-note">审核说明</FieldLabel>
						<Textarea
							id="sales-submit-note"
							value={comment}
							onChange={(event) => setComment(event.target.value)}
							maxLength={2000}
							rows={2}
						/>
					</Field>
					<Button
						type="button"
						size="sm"
						className="self-start"
						disabled={!approver || submit.isPending}
						onClick={() =>
							submit.mutate({
								id: order.id,
								approverId: approver,
								fallbackApproverId: fallback || null,
								comment: comment.trim() || null,
							})
						}
					>
						提交审核
					</Button>
				</FieldGroup>
			)}
			{order.canReview && (
				<FieldGroup className="gap-3">
					<Field>
						<FieldLabel htmlFor="sales-review-note">审核意见</FieldLabel>
						<Textarea
							id="sales-review-note"
							value={comment}
							onChange={(event) => setComment(event.target.value)}
							maxLength={2000}
							rows={2}
						/>
					</Field>
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							size="sm"
							disabled={review.isPending}
							onClick={() =>
								review.mutate({
									id: order.id,
									round: order.approvalRound,
									decision: "APPROVED",
									comment: comment.trim() || null,
								})
							}
						>
							通过审核
						</Button>
						<Button
							type="button"
							size="sm"
							variant="outline"
							disabled={!comment.trim() || review.isPending}
							onClick={() =>
								review.mutate({
									id: order.id,
									round: order.approvalRound,
									decision: "REJECTED",
									comment: comment.trim(),
								})
							}
						>
							驳回
						</Button>
					</div>
				</FieldGroup>
			)}
			{order.approvalEvents.length ? (
				<ul className="divide-y">
					{order.approvalEvents.map((event) => (
						<li key={event.id} className="flex flex-wrap gap-2 py-2 text-sm">
							<span>
								{event.event === "SUBMITTED"
									? "提交审核"
									: event.event === "APPROVED" || event.event === "REJECTED"
										? approvalLabels[event.event]
										: event.event}
							</span>
							<time className="text-muted-foreground">
								{new Date(event.createdAt).toLocaleString("zh-CN")}
							</time>
							{event.comment ? <span>{event.comment}</span> : null}
						</li>
					))}
				</ul>
			) : null}
		</div>
	);
}

export function SalesMilestones({
	order,
	users,
	viewerId,
	onChanged,
}: {
	order: Order;
	users: Person[];
	viewerId?: string;
	onChanged: () => void;
}) {
	const [editing, setEditing] = useState<string | null>(null);
	const manages = order.canEdit && canOperateSalesOrder(order);
	const edited = order.milestones.find((step) => step.id === editing);
	return (
		<div className="space-y-3">
			{manages && (
				<Button
					type="button"
					size="sm"
					variant="outline"
					onClick={() => setEditing("new")}
				>
					新增跟单节点
				</Button>
			)}
			{editing && (
				<MilestoneEditor
					key={editing}
					orderId={order.id}
					step={edited}
					users={users}
					manages={manages}
					onSave={() => {
						setEditing(null);
						onChanged();
					}}
					onCancel={() => setEditing(null)}
				/>
			)}
			{!order.milestones.length ? (
				<p className="text-muted-foreground text-sm">暂无跟单节点</p>
			) : null}
			<ul className="divide-y">
				{order.milestones.map((step) => {
					const owner = users.find((user) => user.id === step.ownerId);
					return (
						<li
							key={step.id}
							className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
						>
							<div className="min-w-0 space-y-1">
								<p className="font-medium">{step.name}</p>
								<p className="flex flex-wrap gap-2 text-muted-foreground">
									<span>{stepLabels[step.status]}</span>
									{owner && <span>{owner.name}</span>}
									{step.dueDate && (
										<span>截止 {step.dueDate.slice(0, 10)}</span>
									)}
									{step.actualDate && (
										<span>实际 {step.actualDate.slice(0, 10)}</span>
									)}
								</p>
								{step.note && (
									<p className="whitespace-pre-wrap break-words">{step.note}</p>
								)}
							</div>
							{(manages ||
								(canOperateSalesOrder(order) &&
									order.canTrack &&
									step.ownerId === viewerId)) && (
								<Button
									type="button"
									size="sm"
									variant="ghost"
									onClick={() => setEditing(step.id)}
								>
									编辑节点
								</Button>
							)}
						</li>
					);
				})}
			</ul>
		</div>
	);
}

function MilestoneEditor({
	orderId,
	step,
	users,
	manages,
	onSave,
	onCancel,
}: {
	orderId: string;
	step?: Step;
	users: Person[];
	manages: boolean;
	onSave: () => void;
	onCancel: () => void;
}) {
	const trpc = useTRPC();
	const [name, setName] = useState(step?.name ?? "");
	const [owner, setOwner] = useState(step?.ownerId ?? "");
	const [planned, setPlanned] = useState(step?.plannedDate?.slice(0, 10) ?? "");
	const [due, setDue] = useState(step?.dueDate?.slice(0, 10) ?? "");
	const [actual, setActual] = useState(step?.actualDate?.slice(0, 10) ?? "");
	const [note, setNote] = useState(step?.note ?? "");
	const [status, setStatus] = useState<Step["status"]>(
		step?.status ?? "PENDING",
	);
	const mutation = useMutation(
		trpc.deals.saveSalesMilestone.mutationOptions({
			onSuccess: onSave,
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<FieldGroup className="rounded-md border p-3">
			{manages && (
				<>
					<Field>
						<FieldLabel htmlFor="milestone-name">节点名称</FieldLabel>
						<Input
							id="milestone-name"
							value={name}
							onChange={(event) => setName(event.target.value)}
							maxLength={120}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor="milestone-owner">负责人</FieldLabel>
						<select
							id="milestone-owner"
							className="h-8 rounded-md border bg-background px-2 text-sm"
							value={owner}
							onChange={(event) => setOwner(event.target.value)}
						>
							<option value="">未分配</option>
							{users.map((user) => (
								<option key={user.id} value={user.id}>
									{user.name}
								</option>
							))}
						</select>
					</Field>
					<Field>
						<FieldLabel htmlFor="milestone-planned">计划日期</FieldLabel>
						<Input
							id="milestone-planned"
							type="date"
							value={planned}
							onChange={(event) => setPlanned(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor="milestone-due">截止日期</FieldLabel>
						<Input
							id="milestone-due"
							type="date"
							value={due}
							onChange={(event) => setDue(event.target.value)}
						/>
					</Field>
				</>
			)}
			<Field>
				<FieldLabel htmlFor="milestone-actual">实际日期</FieldLabel>
				<Input
					id="milestone-actual"
					type="date"
					value={actual}
					onChange={(event) => setActual(event.target.value)}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor="milestone-status">节点状态</FieldLabel>
				<select
					id="milestone-status"
					className="h-8 rounded-md border bg-background px-2 text-sm"
					value={status}
					onChange={(event) => {
						const next = event.target.value;
						if (
							next === "PENDING" ||
							next === "IN_PROGRESS" ||
							next === "COMPLETED" ||
							next === "CANCELLED"
						)
							setStatus(next);
					}}
				>
					{Object.entries(stepLabels).map(([value, label]) => (
						<option key={value} value={value}>
							{label}
						</option>
					))}
				</select>
			</Field>
			<Field>
				<FieldLabel htmlFor="milestone-note">跟单备注</FieldLabel>
				<Textarea
					id="milestone-note"
					value={note}
					onChange={(event) => setNote(event.target.value)}
					maxLength={2000}
					rows={2}
				/>
			</Field>
			<div className="flex gap-2">
				<Button
					type="button"
					size="sm"
					disabled={!name.trim() || mutation.isPending}
					onClick={() =>
						mutation.mutate({
							id: orderId,
							milestoneId: step?.id,
							name,
							ownerId: owner || null,
							plannedDate: planned || null,
							dueDate: due || null,
							actualDate: actual || null,
							status,
							note: note.trim() || null,
						})
					}
				>
					保存节点
				</Button>
				<Button type="button" size="sm" variant="ghost" onClick={onCancel}>
					取消
				</Button>
			</div>
		</FieldGroup>
	);
}
