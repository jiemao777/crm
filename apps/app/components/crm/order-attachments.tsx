"use client";

import { Button } from "@crm/ui/components/button";
import { Spinner } from "@crm/ui/components/spinner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { toast } from "sonner";

type Attachment = { id: string; name: string; version: number };
type Attachments = {
	rows: Attachment[];
	canUpload: boolean;
	canDelete: boolean;
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url, init);
	if (!response.ok) {
		const result = await response.json().catch(() => null);
		throw new Error(
			typeof result?.message === "string" ? result.message : "订单附件操作失败",
		);
	}
	return response.json();
}

export function OrderAttachments({ orderId }: { orderId: string }) {
	const url = `/api/order-attachments/${encodeURIComponent(orderId)}`;
	const queryKey = ["order-attachments", orderId];
	const queryClient = useQueryClient();
	const fileInput = useRef<HTMLInputElement>(null);
	const attachments = useQuery({
		queryKey,
		queryFn: ({ signal }) => request<Attachments>(url, { signal }),
	});
	const invalidate = () => queryClient.invalidateQueries({ queryKey });
	const upload = useMutation({
		mutationFn: (file: File) => {
			const body = new FormData();
			body.set("file", file);
			return request(url, {
				method: "POST",
				headers: { "x-order-attachment": "upload" },
				body,
			});
		},
		onSuccess: () => {
			toast.success("订单附件已上传");
			return invalidate();
		},
		onError: (error) => toast.error(error.message),
	});
	const remove = useMutation({
		mutationFn: (attachment: Attachment) =>
			request(
				`${url}/${encodeURIComponent(attachment.id)}?version=${attachment.version}`,
				{ method: "DELETE", headers: { "x-order-attachment": "delete" } },
			),
		onSuccess: () => {
			toast.success("订单附件已删除");
			return invalidate();
		},
		onError: (error) => {
			toast.error(error.message);
			return invalidate();
		},
	});
	if (attachments.isPending) return <Spinner aria-label="正在读取订单附件" />;
	if (attachments.isError)
		return (
			<p role="alert" className="text-sm text-muted-foreground">
				{attachments.error.message}
			</p>
		);
	const busy = upload.isPending || remove.isPending;
	const { rows, canUpload, canDelete } = attachments.data;
	return (
		<div className="flex flex-col gap-3">
			{canUpload && (
				<div>
					<input
						ref={fileInput}
						type="file"
						hidden
						onChange={(event) => {
							const file = event.currentTarget.files?.[0];
							event.currentTarget.value = "";
							if (file) upload.mutate(file);
						}}
					/>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={busy}
						onClick={() => fileInput.current?.click()}
					>
						{upload.isPending ? "正在上传…" : "上传附件"}
					</Button>
				</div>
			)}
			{rows.length === 0 ? (
				<p className="text-sm text-muted-foreground">暂无订单附件</p>
			) : (
				<ul className="divide-y">
					{rows.map((attachment) => (
						<li
							key={attachment.id}
							className="flex items-center justify-between gap-3 py-2 text-sm"
						>
							<span className="min-w-0 truncate" title={attachment.name}>
								{attachment.name}
							</span>
							{canDelete && (
								<Button
									type="button"
									variant="ghost"
									size="sm"
									disabled={busy}
									aria-label={`删除附件 ${attachment.name}`}
									onClick={() => {
										if (window.confirm(`删除附件「${attachment.name}」？`))
											remove.mutate(attachment);
									}}
								>
									删除
								</Button>
							)}
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
