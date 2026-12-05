"use client";

import {
	type CustomerDuplicateField,
	type CustomerDuplicateRejection,
	customerDuplicateRejection,
} from "@crm/db/customer-duplicate-policy";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

const labels: Record<CustomerDuplicateField, [string, string]> = {
	customerNumber: ["客户编号", "Customer number"],
	name: ["公司名称", "Company name"],
	shortName: ["公司简称", "Short name"],
	website: ["公司网址", "Website"],
	fax: ["传真", "Fax"],
	email: ["邮箱", "Email"],
	phone: ["座机", "Telephone"],
	address: ["地址", "Address"],
	contactPhone: ["联系电话", "Contact phone"],
	socialPlatform: ["社交平台", "Social platform"],
};
type Warning = Extract<
	CustomerDuplicateRejection,
	{ status: "CONFIRMATION_REQUIRED" }
>;

export function useCustomerDuplicateConfirmation<Input>(
	retry: (input: Input, confirmation: Warning["confirmation"]) => void,
) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const [pending, setPending] = useState<{
		input: Input;
		warning: Warning;
	} | null>(null);
	const pendingRef = useRef<typeof pending>(null);
	function clear() {
		pendingRef.current = null;
		setPending(null);
	}
	const fields = (values: CustomerDuplicateField[]) =>
		values.map((field) => labels[field][zh ? 0 : 1]).join(zh ? "、" : ", ");
	function handle(error: unknown, input: Input) {
		if (typeof error !== "object" || error === null || !("data" in error))
			return false;
		const data = error.data;
		if (typeof data !== "object" || data === null || !("duplicate" in data))
			return false;
		const parsed = customerDuplicateRejection.safeParse(data.duplicate);
		if (!parsed.success) return false;
		if (parsed.data.status === "BLOCKED") {
			clear();
			toast.error(
				zh
					? localizeUiText(language, {
							parts: ["以下字段重复，无法保存：", ""],
							values: [fields(parsed.data.blocked)],
						})
					: `Cannot save duplicate fields: ${fields(parsed.data.blocked)}`,
			);
		} else {
			const snapshot = { input: structuredClone(input), warning: parsed.data };
			pendingRef.current = snapshot;
			setPending(snapshot);
		}
		return true;
	}
	return {
		handle,
		clear,
		dialog: (
			<AlertDialog
				open={pending !== null}
				onOpenChange={(open) => {
					if (!open) clear();
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{zh
								? localizeUiText(language, "重复字段确认")
								: "Confirm duplicate fields"}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{zh
								? localizeUiText(language, {
										parts: [
											"本次提交的以下字段已有记录：",
											"。是否仍保存本次提交？",
										],
										values: [fields(pending?.warning.warnings ?? [])],
									})
								: `Existing records match these submitted fields: ${fields(pending?.warning.warnings ?? [])}. Save this submission anyway?`}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>
							{zh ? localizeUiText(language, "返回修改") : "Back to edit"}
						</AlertDialogCancel>
						<Button
							onClick={() => {
								const snapshot = pendingRef.current;
								if (!snapshot) return;
								clear();
								retry(snapshot.input, snapshot.warning.confirmation);
							}}
						>
							{zh ? localizeUiText(language, "确认保存") : "Save anyway"}
						</Button>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		),
	};
}
