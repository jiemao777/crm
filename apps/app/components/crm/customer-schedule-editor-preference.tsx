"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";

export function CustomerScheduleEditorPreference({
	disabled,
}: {
	disabled: boolean;
}) {
	const id = useId();
	const { language } = useLanguage();
	const zh = language === "zh";
	const trpc = useTRPC();
	const cache = useQueryClient();
	const busy = useRef(false);
	const [error, setError] = useState("");
	const query = useQuery({
		...trpc.companies.scheduleEditorPreferences.queryOptions(),
		staleTime: 0,
		retry: false,
	});
	const save = useMutation(
		trpc.companies.saveScheduleEditorPreferences.mutationOptions(),
	);
	async function change(defaultFullEditor: boolean) {
		if (busy.current || disabled || query.isError || !query.data) return;
		busy.current = true;
		setError("");
		try {
			const result = await save.mutateAsync({
				defaultFullEditor,
				version: query.data.version,
			});
			cache.setQueryData(
				trpc.companies.scheduleEditorPreferences.queryKey(),
				result,
			);
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
			await query.refetch();
		} finally {
			busy.current = false;
		}
	}
	return (
		<>
			<Field orientation="horizontal">
				<Checkbox
					id={id}
					checked={!query.isError && (query.data?.defaultFullEditor ?? false)}
					disabled={
						disabled ||
						query.isFetching ||
						query.isPending ||
						query.isError ||
						save.isPending
					}
					onCheckedChange={(value) => void change(value === true)}
				/>
				<FieldLabel htmlFor={id}>
					{zh ? "以后默认完整编辑" : "Use full editor by default"}
				</FieldLabel>
			</Field>
			{(error || query.isError) && (
				<p role="alert">
					{error ||
						(zh ? "编辑偏好读取失败" : "Could not load editor preference")}
				</p>
			)}
			{query.isError && (
				<Button
					type="button"
					variant="outline"
					disabled={disabled || query.isFetching}
					onClick={() => void query.refetch()}
				>
					{zh ? "重试编辑偏好" : "Retry preference"}
				</Button>
			)}
		</>
	);
}
