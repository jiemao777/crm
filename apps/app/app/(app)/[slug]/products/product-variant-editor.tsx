"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";

export function ProductVariantEditor({
	productId,
	productVersion,
	variant,
	onSaved,
	onReload,
	onClose,
	onWorking,
}: {
	productId: string;
	productVersion: number;
	variant: {
		id: string;
		version: number;
		position: number;
		notes: string;
		description: string;
		costPrice: string | null;
		costCurrency: string | null;
	};
	onSaved: () => Promise<unknown>;
	onReload: () => Promise<unknown>;
	onClose: () => void;
	onWorking?: (pending: boolean) => void;
}) {
	const trpc = useTRPC();
	const prefix = useId();
	const [notes, setNotes] = useState(variant.notes ?? "");
	const [description, setDescription] = useState(variant.description ?? "");
	const [amount, setAmount] = useState(variant.costPrice ?? "");
	const [currency, setCurrency] = useState(variant.costCurrency ?? "");
	const save = useMutation({
		...trpc.products.updateVariant.mutationOptions(),
		retry: false,
	});
	return (
		<form
			aria-label={`编辑规格明细 ${variant.position + 1}`}
			onSubmit={async (event) => {
				event.preventDefault();
				if (save.isPending || save.isError) return;
				onWorking?.(true);
				try {
					await save.mutateAsync({
						productId,
						productVersion,
						id: variant.id,
						version: variant.version,
						notes,
						description,
						cost:
							amount.trim() === "" ? null : { amount: amount.trim(), currency },
					});
					await onSaved();
				} catch {
					return;
				} finally {
					onWorking?.(false);
				}
			}}
		>
			<FieldGroup>
				<FieldLabel>编辑规格明细 {variant.position + 1}</FieldLabel>
				<Field>
					<FieldLabel htmlFor={`${prefix}-notes`}>规格备注</FieldLabel>
					<Textarea
						id={`${prefix}-notes`}
						value={notes}
						maxLength={20000}
						disabled={save.isPending}
						onChange={(event) => setNotes(event.target.value)}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor={`${prefix}-description`}>规格描述</FieldLabel>
					<Textarea
						id={`${prefix}-description`}
						value={description}
						maxLength={20000}
						disabled={save.isPending}
						onChange={(event) => setDescription(event.target.value)}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor={`${prefix}-amount`}>含税成本价</FieldLabel>
					<Input
						id={`${prefix}-amount`}
						inputMode="decimal"
						value={amount}
						maxLength={19}
						pattern="(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?"
						disabled={save.isPending}
						onChange={(event) => setAmount(event.target.value)}
					/>
					<p>金额留空时清空成本价和币种。</p>
				</Field>
				<Field>
					<FieldLabel htmlFor={`${prefix}-currency`}>成本价币种</FieldLabel>
					<Input
						id={`${prefix}-currency`}
						value={currency}
						maxLength={3}
						pattern="[A-Z]{3}"
						required={amount.trim() !== ""}
						placeholder="USD、CNY 等三位币种代码"
						disabled={save.isPending || amount.trim() === ""}
						onChange={(event) => setCurrency(event.target.value.toUpperCase())}
					/>
				</Field>
				{save.isError && (
					<Alert>
						<AlertDescription>
							明细保存未确认：{save.error.message}
							<Button
								type="button"
								variant="outline"
								onClick={() => void onReload()}
							>
								重新加载并放弃本次修改
							</Button>
						</AlertDescription>
					</Alert>
				)}
				<Button type="submit" disabled={save.isPending || save.isError}>
					{save.isPending ? "正在保存…" : "保存规格资料"}
				</Button>
				<Button
					type="button"
					variant="outline"
					disabled={save.isPending}
					onClick={onClose}
				>
					取消编辑
				</Button>
			</FieldGroup>
		</form>
	);
}
