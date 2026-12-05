"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { Spinner } from "@crm/ui/components/spinner";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

type Target = "COMPANY" | "CONTACT";

type SavedValues = unknown;

function initialDraft(values: SavedValues): Record<string, string> {
	const draft: Record<string, string> = {};
	if (values && typeof values === "object" && !Array.isArray(values))
		for (const [key, value] of Object.entries(values))
			draft[key] = value === null || value === undefined ? "" : String(value);
	return draft;
}

export function CustomFieldsPanel({
	target,
	id,
}: {
	target: Target;
	id: string;
}) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const trpc = useTRPC();
	const definitions = useQuery(
		trpc.customerFields.list.queryOptions({ page: 1, pageSize: 200, q: "" }),
	);
	const values = useQuery(
		trpc.customerFields.values.queryOptions({ target, id }),
	);
	const visible = (definitions.data?.rows ?? []).filter((row) => row.visible);
	if (definitions.isError)
		return (
			<Alert>
				<AlertDescription>{definitions.error.message}</AlertDescription>
			</Alert>
		);
	if (definitions.isPending) return <Spinner />;
	if (visible.length === 0)
		return (
			<p>
				{localizeUiText(
					language,
					"暂无可显示的自定义字段",
					"No visible custom fields",
				)}
			</p>
		);
	if (values.isError)
		return (
			<Alert>
				<AlertDescription>{values.error.message}</AlertDescription>
			</Alert>
		);
	return (
		<CustomFieldsForm
			key={`${target}:${id}:${JSON.stringify(values.data?.values ?? {})}`}
			target={target}
			id={id}
			initial={values.data?.values ?? {}}
			rows={visible}
			manage={true}
			zh={zh}
		/>
	);
}

function CustomFieldsForm({
	target,
	id,
	initial,
	rows,
	zh,
}: {
	target: Target;
	id: string;
	initial: Record<string, string | number | null>;
	rows: Array<{
		id: string;
		name: string;
		type: string;
		required: boolean;
	}>;
	manage: boolean;
	zh: boolean;
}) {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const cache = useCrmCache();
	const save = useMutation(trpc.customerFields.setValues.mutationOptions());
	const [draft, setDraft] = useState<Record<string, string>>(() =>
		initialDraft(initial),
	);
	const [error, setError] = useState<string | null>(null);
	if (rows.length === 0) return null;
	const submit = async () => {
		setError(null);
		try {
			const payload: Record<string, string | number | null> = {};
			for (const row of rows) {
				const raw = draft[row.id] ?? "";
				if (raw.trim() === "") {
					payload[row.id] = null;
					continue;
				}
				payload[row.id] = row.type === "NUMBER" ? Number(raw) : raw.trim();
			}
			await save.mutateAsync({ target, id, values: payload });
			if (target === "COMPANY") await cache.company(id);
			else await cache.contact(id);
			toast.success(
				zh
					? localizeUiText(language, "已保存自定义字段")
					: "Custom fields saved",
			);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		}
	};
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{zh ? localizeUiText(language, "自定义字段") : "Custom fields"}
				</CardTitle>
			</CardHeader>
			<CardContent>
				<FieldGroup>
					{rows.map((row) => {
						const required = row.required;
						return (
							<Field key={row.id}>
								<FieldLabel htmlFor={`custom-${target}-${row.id}`}>
									{row.name}
									{required ? " *" : ""}
								</FieldLabel>
								<Input
									id={`custom-${target}-${row.id}`}
									inputMode={row.type === "NUMBER" ? "decimal" : "text"}
									placeholder={
										row.type === "DATE"
											? zh
												? localizeUiText(language, "例如 2026-12-31")
												: "For example 2026-12-31"
											: undefined
									}
									value={draft[row.id] ?? ""}
									disabled={save.isPending}
									onChange={(event) =>
										setDraft({ ...draft, [row.id]: event.target.value })
									}
								/>
							</Field>
						);
					})}
					{error && <p role="alert">{error}</p>}
					<Field orientation="horizontal">
						<Button
							variant="default"
							disabled={save.isPending}
							onClick={() => void submit()}
						>
							{save.isPending ? <Spinner /> : null}
							{zh
								? localizeUiText(language, "保存自定义字段")
								: "Save custom fields"}
						</Button>
					</Field>
				</FieldGroup>
			</CardContent>
		</Card>
	);
}
