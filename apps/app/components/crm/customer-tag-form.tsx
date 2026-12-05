"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { CustomerTag } from "@crm/ui/components/customer-tag";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";

type Tag = RouterOutputs["customerSettings"]["tags"]["rows"][number];
type Scope = "COMPANY" | "PRIVATE";

export function CustomerTagForm({
	tag,
	scope,
	disabled,
	onSaved,
	onRefresh,
	onReload,
}: {
	tag?: Tag;
	scope: Scope;
	disabled: boolean;
	onSaved: (tag: Tag) => Promise<void>;
	onRefresh: () => Promise<void>;
	onReload?: () => void;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const nameId = useId();
	const colorId = useId();
	const [name, setName] = useState(tag?.name ?? "");
	const [color, setColor] = useState(tag?.color ?? "#0A6AFF");
	const succeeded = async (savedTag: Tag) => {
		await onSaved(savedTag);
		toast.success(zh ? localizeUiText(language, "标签已保存") : "Tag saved");
	};
	const company = useMutation(
		trpc.customerSettings.saveCompanyTag.mutationOptions({
			onSuccess: succeeded,
			onError: onRefresh,
		}),
	);
	const personal = useMutation(
		trpc.customerSettings.savePrivateTag.mutationOptions({
			onSuccess: succeeded,
			onError: onRefresh,
		}),
	);
	const save = scope === "COMPANY" ? company : personal;
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				event.stopPropagation();
				if (disabled || save.isPending || !name.trim()) return;
				const input = { id: tag?.id, version: tag?.version ?? 0, name, color };
				if (scope === "COMPANY") company.mutate({ ...input, scope: "COMPANY" });
				else personal.mutate({ ...input, scope: "PRIVATE" });
			}}
		>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor={nameId}>
						{zh ? localizeUiText(language, "标签名称") : "Tag name"}
					</FieldLabel>
					<Input
						id={nameId}
						value={name}
						onChange={(event) => setName(event.target.value)}
						maxLength={100}
						required
						disabled={disabled || save.isPending}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor={colorId}>
						{zh ? localizeUiText(language, "标签颜色") : "Tag color"}
					</FieldLabel>
					<Input
						id={colorId}
						type="color"
						value={color}
						onChange={(event) => setColor(event.target.value.toUpperCase())}
						disabled={disabled || save.isPending}
					/>
					<FieldDescription>{color}</FieldDescription>
				</Field>
				<CustomerTag
					name={
						name || (zh ? localizeUiText(language, "标签预览") : "Tag preview")
					}
					color={color}
				/>
				{save.isError && (
					<Alert>
						<AlertDescription>{save.error.message}</AlertDescription>
						{tag && onReload && (
							<Button type="button" variant="outline" onClick={onReload}>
								{zh
									? localizeUiText(language, "重新加载当前标签")
									: "Reload current tag"}
							</Button>
						)}
					</Alert>
				)}
				<Button
					type="submit"
					disabled={disabled || save.isPending || !name.trim()}
				>
					{zh ? localizeUiText(language, "保存") : "Save"}
				</Button>
			</FieldGroup>
		</form>
	);
}
