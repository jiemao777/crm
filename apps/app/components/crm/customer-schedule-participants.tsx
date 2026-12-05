"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";

export function CustomerScheduleParticipants({
	companyId,
	selected,
	onChange,
	disabled,
	canAssign,
}: {
	companyId?: string;
	selected: Array<{ id: string; name: string }>;
	onChange: (value: Array<{ id: string; name: string }>) => void;
	disabled: boolean;
	canAssign: boolean;
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const trpc = useTRPC();
	const id = useId();
	const [search, setSearch] = useState("");
	const [cursors, setCursors] = useState<Array<string | null>>([null]);
	const query = useQuery({
		...trpc.companies.scheduleParticipantOptions.queryOptions({
			companyId,
			search,
			cursor: cursors.at(-1) ?? null,
		}),
		enabled: canAssign,
	});
	const rows = query.isError ? [] : (query.data?.rows ?? []);
	function toggle(row: { id: string; name: string }) {
		if (disabled) return;
		if (selected.some((value) => value.id === row.id))
			onChange(selected.filter((value) => value.id !== row.id));
		else if (selected.length < 100) onChange([...selected, row]);
	}
	return (
		<FieldGroup>
			<Field>
				<FieldLabel>{zh ? "参与人" : "Participants"}</FieldLabel>
				{selected.map((row) => (
					<Button
						key={row.id}
						variant="outline"
						size="sm"
						disabled={disabled || !canAssign}
						onClick={() => toggle(row)}
						aria-label={`${zh ? "移除参与人" : "Remove participant"} ${row.name}`}
					>
						{row.name}
					</Button>
				))}
				{!selected.length && (
					<p role="alert">
						{zh ? "至少选择一位参与人" : "Select at least one participant"}
					</p>
				)}
			</Field>
			{canAssign && (
				<>
					<Field>
						<FieldLabel htmlFor={`${id}-search`}>
							{zh ? "搜索参与人" : "Search participants"}
						</FieldLabel>
						<Input
							id={`${id}-search`}
							value={search}
							maxLength={100}
							disabled={disabled}
							onChange={(event) => {
								setSearch(event.target.value);
								setCursors([null]);
							}}
						/>
					</Field>
					{query.isPending ? (
						<p>{zh ? "加载中…" : "Loading…"}</p>
					) : query.isError ? (
						<>
							<p role="alert">
								{zh ? "参与人加载失败" : "Could not load participants"}
							</p>
							<Button
								variant="outline"
								disabled={disabled}
								onClick={() => void query.refetch()}
							>
								{zh ? "重试参与人" : "Retry participants"}
							</Button>
						</>
					) : (
						<>
							{rows.map((row) => (
								<Field key={row.id} orientation="horizontal">
									<Checkbox
										id={`${id}-${row.id}`}
										checked={selected.some((value) => value.id === row.id)}
										disabled={
											disabled ||
											(selected.length >= 100 &&
												!selected.some((value) => value.id === row.id))
										}
										onCheckedChange={() => toggle(row)}
									/>
									<FieldLabel htmlFor={`${id}-${row.id}`}>
										{row.name}
									</FieldLabel>
								</Field>
							))}
							{!rows.length && (
								<p>
									{zh
										? "本页没有可选参与人"
										: "No eligible participants on this page"}
								</p>
							)}
							{(cursors.length > 1 || query.data?.nextCursor) && (
								<>
									<Button
										variant="outline"
										size="sm"
										disabled={
											disabled || query.isFetching || cursors.length === 1
										}
										onClick={() => setCursors((value) => value.slice(0, -1))}
									>
										{zh ? "上一页参与人" : "Previous participants"}
									</Button>
									<Button
										variant="outline"
										size="sm"
										disabled={
											disabled || query.isFetching || !query.data?.nextCursor
										}
										onClick={() => {
											const next = query.data?.nextCursor;
											if (next) setCursors((value) => [...value, next]);
										}}
									>
										{zh ? "下一页参与人" : "Next participants"}
									</Button>
								</>
							)}
						</>
					)}
				</>
			)}
		</FieldGroup>
	);
}
