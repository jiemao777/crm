"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { useState } from "react";

export function CustomerCrossPageSelection({
	active,
	available,
	disabled,
	language,
	onSelectAll,
	onCancelAll,
}: {
	active: boolean;
	available: boolean;
	disabled?: boolean;
	language: "zh" | "zh-Hant" | "en";
	onSelectAll: () => Promise<void>;
	onCancelAll: () => void;
}) {
	const [open, setOpen] = useState(false);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string>();
	const zh = language !== "en";
	const text = (simplified: string, traditional: string) =>
		language === "zh-Hant" ? traditional : simplified;
	if (!active && !available) return null;
	return (
		<>
			<Button
				variant="ghost"
				disabled={disabled || pending}
				onClick={() => {
					if (active) onCancelAll();
					else {
						setError(undefined);
						setOpen(true);
					}
				}}
			>
				{active
					? zh
						? text("取消跨页全选", "取消跨頁全選")
						: "Cancel selection across pages"
					: zh
						? text("跨页全选", "跨頁全選")
						: "Select across pages"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!pending) setOpen(value);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{zh ? "提示" : "Notice"}</DialogTitle>
						<DialogDescription>
							{zh
								? text("您勾选了全部，操作时间将会比较长，是否继续？", "您勾選了全部，操作時間將會比較長，是否繼續？")
								: "You selected all customers. This may take longer. Continue?"}
						</DialogDescription>
					</DialogHeader>
					{error && <p role="alert">{error}</p>}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={pending}
							onClick={() => setOpen(false)}
						>
							{zh ? "取消" : "Cancel"}
						</Button>
						<Button
							disabled={disabled || pending}
							onClick={async () => {
								if (pending || disabled) return;
								setPending(true);
								setError(undefined);
								try {
									await onSelectAll();
									setOpen(false);
								} catch (failure) {
									setError(
										failure instanceof Error
											? failure.message
											: String(failure),
									);
								} finally {
									setPending(false);
								}
							}}
						>
							{pending
								? zh
									? text("正在选择", "正在選擇")
									: "Selecting"
								: zh
									? text("确定", "確定")
									: "Confirm"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
