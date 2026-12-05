"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { z } from "zod";
import { useLanguage } from "@/lib/i18n";

const text = z
	.string()
	.max(120)
	.refine((value) =>
		[...value].every((character) => character.charCodeAt(0) >= 32),
	)
	.nullable();
export const orderDocumentPrintSettings = z
	.array(
		z
			.object({
				sheet: z.string().min(1).max(31),
				paperSize: z.literal("A4").optional(),
				header: text.optional(),
				footer: text.optional(),
				rowBreaks: z
					.array(z.number().int().min(1).max(1048575))
					.max(200)
					.refine((values) => new Set(values).size === values.length)
					.optional(),
			})
			.strict()
			.refine(
				(value) =>
					value.paperSize !== undefined ||
					value.header !== undefined ||
					value.footer !== undefined ||
					value.rowBreaks !== undefined,
			),
	)
	.min(1)
	.max(100)
	.refine(
		(values) =>
			new Set(values.map((value) => value.sheet)).size === values.length,
	);
type Settings = z.infer<typeof orderDocumentPrintSettings>;

function RowBreakFields({
	value,
	onChange,
	disabled,
	zh,
}: {
	value: number[] | undefined;
	onChange: (rows: number[] | undefined) => boolean;
	disabled: boolean;
	zh: boolean;
}) {
	const id = useId();
	const [raw, setRaw] = useState(value?.join(", ") ?? "");
	const [error, setError] = useState<string>();
	return (
		<Field>
			<FieldLabel htmlFor={id}>
				{zh
					? "分页位置（在指定行之后，逗号分隔）"
					: "Page breaks after rows (comma separated)"}
			</FieldLabel>
			<Input
				id={id}
				disabled={disabled}
				value={raw}
				placeholder="20, 40"
				onChange={(event) => setRaw(event.target.value)}
			/>
			<Button
				variant="outline"
				disabled={disabled}
				onClick={() => {
					try {
						const rows = raw.trim()
							? raw
									.split(/[,，]/)
									.map((row) =>
										/^\d+$/.test(row.trim()) ? Number(row.trim()) : Number.NaN,
									)
							: [];
						const parsed = z
							.array(z.number().int().min(1).max(1048575))
							.max(200)
							.refine((rows) => new Set(rows).size === rows.length)
							.safeParse(rows);
						if (!parsed.success)
							throw new Error(
								zh
									? "请输入不重复的有效行号"
									: "Enter distinct valid row numbers",
							);
						if (onChange(parsed.data)) setError(undefined);
					} catch (failure) {
						setError(
							failure instanceof Error ? failure.message : String(failure),
						);
					}
				}}
			>
				{zh ? "应用分页（留空清除）" : "Apply breaks (blank clears)"}
			</Button>
			<Button
				variant="outline"
				disabled={disabled}
				onClick={() => {
					if (onChange(undefined)) {
						setRaw("");
						setError(undefined);
					}
				}}
			>
				{zh ? "保留原分页设置" : "Keep original page breaks"}
			</Button>
			{error ? (
				<Alert variant="destructive">
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			) : null}
		</Field>
	);
}

export function OrderDocumentPrintSettings({
	userId,
	companyId,
	orderId,
	templateId,
	templateVersion,
	expectedSnapshotSha256,
	value,
	disabled,
	onChange,
}: {
	userId: string;
	companyId: string;
	orderId: string;
	templateId: string;
	templateVersion: number;
	expectedSnapshotSha256: string;
	value: Settings;
	disabled: boolean;
	onChange: (value: Settings) => void;
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const id = useId();
	const [open, setOpen] = useState(false);
	const [sheet, setSheet] = useState<string>();
	const [error, setError] = useState<string>();
	const query = useQuery({
		queryKey: [
			"orderPrintSheets",
			userId,
			companyId,
			orderId,
			templateId,
			templateVersion,
			expectedSnapshotSha256,
		],
		enabled: open && !disabled,
		staleTime: 0,
		refetchInterval: 15000,
		retry: false,
		queryFn: async ({ signal }) => {
			const response = await fetch(
				`/api/order-documents/${encodeURIComponent(companyId)}/preview-grid`,
				{
					method: "POST",
					credentials: "include",
					signal,
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						orderId,
						templateId,
						templateVersion,
						expectedSnapshotSha256,
						rowCount: 1,
						columnCount: 1,
					}),
				},
			);
			const body: unknown = await response.json();
			if (!response.ok)
				throw new Error(
					z.object({ message: z.string() }).safeParse(body).data?.message ??
						(zh ? "页面设置读取失败" : "Page settings unavailable"),
				);
			return z.object({ sheets: z.array(z.string()) }).parse(body);
		},
	});
	const activeSheet =
		sheet && query.data?.sheets.includes(sheet) ? sheet : query.data?.sheets[0];
	const current = value.find((setting) => setting.sheet === activeSheet);
	const update = (patch: Partial<Settings[number]>) => {
		if (!activeSheet || disabled || query.isError || query.isFetching)
			return false;
		try {
			const setting = { ...current, sheet: activeSheet, ...patch };
			const next = value.filter((setting) => setting.sheet !== activeSheet);
			if (
				setting.paperSize !== undefined ||
				setting.header !== undefined ||
				setting.footer !== undefined ||
				setting.rowBreaks !== undefined
			)
				next.push(setting);
			onChange(next);
			setError(undefined);
			return true;
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
			return false;
		}
	};
	return (
		<>
			<Button
				variant="outline"
				disabled={disabled}
				onClick={() => setOpen((value) => !value)}
			>
				{zh ? "页面设置" : "Page settings"}
			</Button>
			{open && !disabled ? (
				<FieldGroup>
					{query.error || error ? (
						<Alert variant="destructive">
							<AlertDescription>
								{error ?? query.error?.message}
								<Button variant="outline" onClick={() => void query.refetch()}>
									{zh ? "重新读取" : "Reload"}
								</Button>
							</AlertDescription>
						</Alert>
					) : null}
					{query.data && !query.isError ? (
						<>
							<Field>
								<FieldLabel>{zh ? "工作表" : "Worksheet"}</FieldLabel>
								<Select
									disabled={query.isFetching}
									value={activeSheet}
									onValueChange={setSheet}
								>
									<SelectTrigger
										aria-label={zh ? "打印工作表" : "Print worksheet"}
									>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{query.data.sheets.map((name) => (
											<SelectItem key={name} value={name}>
												{name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							<Field>
								<FieldLabel>{zh ? "纸张大小" : "Paper size"}</FieldLabel>
								<Select
									disabled={query.isFetching}
									value={current?.paperSize ?? "keep"}
									onValueChange={(value) =>
										update({ paperSize: value === "A4" ? "A4" : undefined })
									}
								>
									<SelectTrigger aria-label={zh ? "纸张大小" : "Paper size"}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="keep">
											{zh ? "保留原设置" : "Keep original"}
										</SelectItem>
										<SelectItem value="A4">A4</SelectItem>
									</SelectContent>
								</Select>
							</Field>
							<RowBreakFields
								key={activeSheet}
								value={current?.rowBreaks}
								disabled={query.isFetching}
								zh={zh}
								onChange={(rowBreaks) => update({ rowBreaks })}
							/>
							{(["header", "footer"] as const).map((kind) => {
								const label =
									kind === "header"
										? zh
											? "页眉"
											: "Header"
										: zh
											? "页脚"
											: "Footer";
								return (
									<Field key={kind}>
										<FieldLabel>{label}</FieldLabel>
										<Select
											disabled={query.isFetching}
											value={
												current?.[kind] === undefined
													? "keep"
													: current[kind] === null
														? "off"
														: "on"
											}
											onValueChange={(value) =>
												update({
													[kind]:
														value === "keep"
															? undefined
															: value === "off"
																? null
																: "",
												})
											}
										>
											<SelectTrigger aria-label={label}>
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value="keep">
													{zh ? "保留原设置" : "Keep original"}
												</SelectItem>
												<SelectItem value="on">
													{zh ? "显示" : "Show"}
												</SelectItem>
												<SelectItem value="off">
													{zh ? "关闭" : "Off"}
												</SelectItem>
											</SelectContent>
										</Select>
										{typeof current?.[kind] === "string" ? (
											<>
												<FieldLabel htmlFor={`${id}-${kind}`}>
													{zh ? `${label}文字` : `${label} text`}
												</FieldLabel>
												<Input
													id={`${id}-${kind}`}
													disabled={query.isFetching}
													maxLength={120}
													value={current[kind]}
													onChange={(event) =>
														update({ [kind]: event.target.value })
													}
												/>
											</>
										) : null}
									</Field>
								);
							})}
						</>
					) : null}
				</FieldGroup>
			) : null}
		</>
	);
}
