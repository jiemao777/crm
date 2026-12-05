"use client";

import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { SampleFeesPanel } from "@/components/crm/sample-fees-panel";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import {
	type RevisionFields,
	SampleField,
	SampleRevisionForm,
	sampleDate,
	sampleSelectClass,
	sampleStatuses,
	sampleToday,
} from "./sample-fields";

type Sample = RouterOutputs["samples"]["detail"];
type Revision = Sample["revisions"][number];

function trackingUrl(courier: string | null) {
	if (!courier) return null;
	if (/dhl/i.test(courier))
		return "https://www.dhl.com/cn-zh/home/tracking.html";
	if (/fedex|联邦快递/i.test(courier))
		return "https://www.fedex.com/zh-cn/tracking.html";
	return null;
}

function revisionFields(revision: Revision): RevisionFields {
	return {
		product: revision.product,
		quantity: revision.quantity,
		variant: revision.variant,
		requirements: revision.requirements,
		notes: revision.notes,
		shipTo: revision.shipTo,
		items: revision.items.map((item) => ({
			productId: item.productId,
			productName: item.productName,
			specification: item.specification,
			unit: item.unit,
			quantity: Number(item.quantity),
			unitPrice: item.unitPrice == null ? null : Number(item.unitPrice),
			notes: item.notes,
		})),
		documentIds: revision.documents.map(({ document }) => document.id),
	};
}

function RevisionLogistics({ revision }: { revision: Revision }) {
	const [feedback, setFeedback] = useState("");
	const lookup = trackingUrl(revision.courier);
	return (
		<section className="grid gap-2">
			<h3 className="font-medium">快递和反馈</h3>
			<dl className="grid gap-2 text-sm sm:grid-cols-2">
				{[
					["收件信息", revision.shipTo],
					["承运商", revision.courier],
					["寄出日期", sampleDate(revision.shippedAt)],
					["签收日期", sampleDate(revision.deliveredAt)],
					["反馈日期", sampleDate(revision.feedbackDate)],
					["确认日期", sampleDate(revision.confirmedAt)],
				].map(([label, value]) => (
					<div key={label}>
						<dt className="text-muted-foreground">{label}</dt>
						<dd className="whitespace-pre-wrap break-words">{value || "—"}</dd>
					</div>
				))}
				<div>
					<dt className="text-muted-foreground">运单号</dt>
					<dd className="flex flex-wrap items-center gap-2">
						<span className="break-all">{revision.trackingNo || "—"}</span>
						{revision.trackingNo && (
							<Button
								variant="outline"
								size="sm"
								onClick={() => {
									if (!revision.trackingNo) return;
									void navigator.clipboard.writeText(revision.trackingNo).then(
										() => setFeedback("运单号已复制"),
										() => setFeedback("复制失败，可选中运单号复制"),
									);
								}}
							>
								复制单号
							</Button>
						)}
						{lookup && revision.trackingNo && (
							<Button variant="outline" size="sm" asChild>
								<a href={lookup} target="_blank" rel="noreferrer">
									官网查件
								</a>
							</Button>
						)}
					</dd>
					{feedback && <p role="status">{feedback}</p>}
				</div>
				<div>
					<dt className="text-muted-foreground">客户反馈</dt>
					<dd className="whitespace-pre-wrap break-words">
						{revision.customerFeedback || "—"}
					</dd>
				</div>
			</dl>
		</section>
	);
}

type Action = "edit" | "shipment" | "delivery" | "feedback" | "new" | "archive";

function DetailContent({
	sample,
	initialRevision,
}: {
	sample: Sample;
	initialRevision?: string;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const url = useWorkspaceUrl();
	const access = useAccess();
	const [selected, setSelected] = useState(initialRevision);
	const [action, setAction] = useState<Action | null>(null);
	const [error, setError] = useState("");
	const current = sample.revisions[0];
	const revision =
		sample.revisions.find((candidate) => candidate.id === selected) ?? current;
	async function complete() {
		setAction(null);
		setError("");
		await Promise.all([
			queryClient.invalidateQueries(
				trpc.samples.detail.queryFilter({ id: sample.id }),
			),
			queryClient.invalidateQueries(trpc.samples.list.pathFilter()),
			queryClient.invalidateQueries(trpc.samples.confirmed.pathFilter()),
		]);
	}
	const onError = (cause: { message: string }) => setError(cause.message);
	const edit = useMutation(
		trpc.samples.updateRevision.mutationOptions({
			onSuccess: complete,
			onError,
		}),
	);
	const shipment = useMutation(
		trpc.samples.recordShipment.mutationOptions({
			onSuccess: complete,
			onError,
		}),
	);
	const delivery = useMutation(
		trpc.samples.recordDelivery.mutationOptions({
			onSuccess: complete,
			onError,
		}),
	);
	const feedback = useMutation(
		trpc.samples.recordFeedback.mutationOptions({
			onSuccess: complete,
			onError,
		}),
	);
	const newRevision = useMutation(
		trpc.samples.newRevision.mutationOptions({
			onSuccess: async () => {
				setSelected(undefined);
				await complete();
			},
			onError,
		}),
	);
	const archive = useMutation(
		trpc.samples.archive.mutationOptions({ onSuccess: complete, onError }),
	);
	const pending =
		edit.isPending ||
		shipment.isPending ||
		delivery.isPending ||
		feedback.isPending ||
		newRevision.isPending ||
		archive.isPending;
	const version = { id: sample.id, expectedVersion: sample.rowVersion };
	const isEditable = sample.editable && revision?.id === current?.id;
	const publicPool = sample.company.poolState === "PUBLIC";
	const canDownload = access.can(
		publicPool ? "customer_pool" : "company",
		"download",
	);
	function open(next: Action | null) {
		setError("");
		setAction(next);
	}
	return (
		<div className="grid gap-4">
			<div className="flex flex-wrap items-center gap-3">
				<Button variant="outline" asChild>
					<Link href={url("/samples")}>返回寄样 / 打样</Link>
				</Button>
				{!publicPool && (
					<Button variant="link" asChild>
						<Link
							href={url(`/companies/${encodeURIComponent(sample.companyId)}`)}
						>
							{sample.company.name}
						</Link>
					</Button>
				)}
				{publicPool && <span>{sample.company.name}</span>}
				<Badge variant="outline">
					{sample.kind === "CUSTOM" ? "定制打样" : "普通寄样"}
				</Badge>
				{sample.archivedAt && <Badge variant="secondary">已归档</Badge>}
			</div>
			{revision ? (
				<section
					className="grid gap-4 rounded-md border bg-card p-4"
					aria-label="打样轮次"
				>
					<div className="flex flex-wrap items-end justify-between gap-3">
						<SampleField label="打样轮次">
							<select
								value={revision.id}
								className={sampleSelectClass}
								disabled={pending}
								onChange={(event) => {
									setSelected(event.target.value);
									open(null);
								}}
							>
								{sample.revisions.map((option) => (
									<option value={option.id} key={option.id}>
										第 {option.version} 轮 · {sampleStatuses[option.status]}
									</option>
								))}
							</select>
						</SampleField>
						<div className="flex flex-wrap gap-2">
							{isEditable &&
								["REQUESTED", "PREPARING"].includes(revision.status) &&
								!revision.shippedAt && (
									<Button
										variant="outline"
										size="sm"
										disabled={pending}
										onClick={() => open("edit")}
									>
										编辑本轮信息
									</Button>
								)}
							{isEditable &&
								["REQUESTED", "PREPARING", "SHIPPED"].includes(
									revision.status,
								) && (
									<Button
										variant="outline"
										size="sm"
										disabled={pending}
										onClick={() => open("shipment")}
									>
										登记寄出
									</Button>
								)}
							{isEditable &&
								["SHIPPED", "DELIVERED"].includes(revision.status) && (
									<Button
										variant="outline"
										size="sm"
										disabled={pending}
										onClick={() => open("delivery")}
									>
										登记签收
									</Button>
								)}
							{isEditable && (
								<Button
									variant="outline"
									size="sm"
									disabled={pending}
									onClick={() => open("feedback")}
								>
									登记反馈 / 确认样品
								</Button>
							)}
							{sample.editable && (
								<Button
									variant="outline"
									size="sm"
									disabled={pending}
									onClick={() => open("new")}
								>
									新增一轮
								</Button>
							)}
							{sample.editable && (
								<Button
									variant="outline"
									size="sm"
									disabled={pending}
									onClick={() => open("archive")}
								>
									归档样品
								</Button>
							)}
						</div>
					</div>
					{action === "edit" && (
						<SampleRevisionForm
							key={revision.id}
							companyId={sample.companyId}
							initial={revisionFields(revision)}
							documents={revision.documents.map(({ document }) => document)}
							pending={pending}
							onCancel={() => open(null)}
							onSubmit={(fields) =>
								edit.mutate({ ...version, revision: fields })
							}
						/>
					)}
					{action === "shipment" && (
						<form
							className="grid gap-3 rounded-md border p-3"
							onSubmit={(event) => {
								event.preventDefault();
								const data = new FormData(event.currentTarget);
								shipment.mutate({
									...version,
									shipTo: String(data.get("shipTo")),
									courier: String(data.get("courier")),
									trackingNo: String(data.get("trackingNo")),
									shippedAt: String(data.get("shippedAt")),
								});
							}}
						>
							<SampleField label="收件信息">
								<Textarea
									name="shipTo"
									maxLength={2000}
									defaultValue={revision.shipTo ?? ""}
									required
								/>
							</SampleField>
							<div className="grid gap-3 sm:grid-cols-3">
								<SampleField label="承运商">
									<Input
										name="courier"
										placeholder="DHL、FedEx 或其他承运商"
										maxLength={200}
										defaultValue={revision.courier ?? ""}
										required
									/>
								</SampleField>
								<SampleField label="运单号">
									<Input
										name="trackingNo"
										maxLength={120}
										defaultValue={revision.trackingNo ?? ""}
										required
									/>
								</SampleField>
								<SampleField label="寄出日期">
									<Input
										name="shippedAt"
										type="date"
										defaultValue={
											sampleDate(revision.shippedAt) || sampleToday()
										}
										required
									/>
								</SampleField>
							</div>
							<ActionButtons pending={pending} onCancel={() => open(null)} />
						</form>
					)}
					{action === "delivery" && (
						<form
							className="grid gap-3 rounded-md border p-3"
							onSubmit={(event) => {
								event.preventDefault();
								delivery.mutate({
									...version,
									deliveredAt: String(
										new FormData(event.currentTarget).get("deliveredAt"),
									),
								});
							}}
						>
							<SampleField label="签收日期">
								<Input
									name="deliveredAt"
									type="date"
									min={sampleDate(revision.shippedAt) || undefined}
									defaultValue={
										sampleDate(revision.deliveredAt) || sampleToday()
									}
									required
								/>
							</SampleField>
							<ActionButtons pending={pending} onCancel={() => open(null)} />
						</form>
					)}
					{action === "feedback" && (
						<form
							className="grid gap-3 rounded-md border p-3"
							onSubmit={(event) => {
								event.preventDefault();
								const data = new FormData(event.currentTarget);
								const decision = data.get("decision");
								feedback.mutate({
									...version,
									feedback: String(data.get("feedback")),
									feedbackDate: String(data.get("feedbackDate")),
									decision:
										decision === "APPROVED" || decision === "REJECTED"
											? decision
											: "RECORDED",
								});
							}}
						>
							<SampleField label="客户反馈">
								<Textarea
									name="feedback"
									maxLength={2000}
									defaultValue={revision.customerFeedback ?? ""}
									required
								/>
							</SampleField>
							<div className="grid gap-2 sm:grid-cols-2">
								<SampleField label="反馈结果">
									<select name="decision" className={sampleSelectClass}>
										<option value="RECORDED">记录反馈</option>
										{revision.status !== "APPROVED" && (
											<>
												<option value="APPROVED">客户已确认</option>
												<option value="REJECTED">需要改版</option>
											</>
										)}
									</select>
								</SampleField>
								<SampleField label="反馈日期">
									<Input
										name="feedbackDate"
										type="date"
										defaultValue={
											sampleDate(revision.feedbackDate) || sampleToday()
										}
										required
									/>
								</SampleField>
							</div>
							<ActionButtons pending={pending} onCancel={() => open(null)} />
						</form>
					)}
					{(action === "new" || action === "archive") && (
						<form
							className="grid gap-3 rounded-md border p-3"
							onSubmit={(event) => {
								event.preventDefault();
								if (action === "new") newRevision.mutate(version);
								else archive.mutate(version);
							}}
						>
							<p>
								{action === "new"
									? "沿用当前轮的规格、要求和附件，新一轮单独记录物流与反馈。"
									: "确认将样品归档？关联的订单和收款记录可继续查看。"}
							</p>
							<ActionButtons
								pending={pending}
								onCancel={() => open(null)}
								label={action === "new" ? "新增一轮" : "确认归档"}
							/>
						</form>
					)}
					{error && (
						<p role="alert" className="text-destructive">
							{error}
						</p>
					)}
					<div className="grid gap-2">
						<h2 className="text-lg font-semibold">{revision.product}</h2>
						<p className="text-sm">
							{revision.quantity} 件
							{revision.variant ? ` · ${revision.variant}` : ""}
						</p>
						{revision.requirements && (
							<p className="whitespace-pre-wrap break-words text-sm">
								打样要求　{revision.requirements}
							</p>
						)}
						{revision.notes && (
							<p className="whitespace-pre-wrap break-words text-sm">
								备注　{revision.notes}
							</p>
						)}
					</div>
					{revision.items.length > 0 && (
						<SimpleTable
							columns={[
								{ header: "产品" },
								{ header: "规格" },
								{ header: "数量" },
								{ header: "单位" },
							]}
						>
							{revision.items.map((line) => (
								<SimpleTableRow key={line.id}>
									<TableCell>{line.productName}</TableCell>
									<TableCell>{line.specification || "—"}</TableCell>
									<TableCell>{line.quantity}</TableCell>
									<TableCell>{line.unit || "—"}</TableCell>
								</SimpleTableRow>
							))}
						</SimpleTable>
					)}
					{revision.documents.length > 0 && (
						<section>
							<h3 className="text-sm font-medium">图纸和照片</h3>
							<ul className="grid gap-1 text-sm">
								{revision.documents.map(({ document }) => (
									<li key={document.id}>
										{canDownload ? (
											<a
												className="break-all text-primary underline"
												href={`/api/customer-documents/${publicPool ? "public" : "private"}/${encodeURIComponent(sample.companyId)}/${encodeURIComponent(document.id)}`}
											>
												{document.name}
											</a>
										) : (
											document.name
										)}
									</li>
								))}
							</ul>
						</section>
					)}
					<RevisionLogistics key={revision.id} revision={revision} />
				</section>
			) : (
				<p>该样品单没有打样轮次。</p>
			)}
			{!publicPool && (
				<SampleFeesPanel sampleId={sample.id} companyId={sample.companyId} />
			)}
		</div>
	);
}

function ActionButtons({
	pending,
	onCancel,
	label = "保存",
}: {
	pending: boolean;
	onCancel: () => void;
	label?: string;
}) {
	return (
		<div className="flex gap-2">
			<Button type="submit" disabled={pending}>
				{pending ? "处理中…" : label}
			</Button>
			<Button
				type="button"
				variant="outline"
				disabled={pending}
				onClick={onCancel}
			>
				取消
			</Button>
		</div>
	);
}

export function SampleDetail({
	sampleId,
	initialRevision,
}: {
	sampleId: string;
	initialRevision?: string;
}) {
	const trpc = useTRPC();
	const sample = useQuery(trpc.samples.detail.queryOptions({ id: sampleId }));
	if (sample.isError)
		return (
			<div className="flex items-center gap-2" role="alert">
				{sample.error.message}
				<Button variant="outline" onClick={() => void sample.refetch()}>
					重试
				</Button>
			</div>
		);
	if (!sample.data) return <p role="status">正在读取样品单</p>;
	return (
		<DetailContent
			key={`${sampleId}:${initialRevision ?? ""}`}
			sample={sample.data}
			initialRevision={initialRevision}
		/>
	);
}
