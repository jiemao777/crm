"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Card, CardContent } from "@crm/ui/components/card";
import {
	Command,
	CommandEmpty,
	CommandInput,
	CommandItem,
	CommandList,
} from "@crm/ui/components/command";
import { Field, FieldDescription, FieldLabel } from "@crm/ui/components/field";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { SettingsNotice } from "@crm/ui/components/settings-page";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import type { inferRouterInputs } from "@trpc/server";
import type { AppRouter } from "api/app-router";
import { useDeferredValue, useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { accessQueryCopy } from "./access-query-copy";

type CheckInput = inferRouterInputs<AppRouter>["accessQuery"]["check"];
type ObjectType = CheckInput["object"];
type Option = { id: string; label: string; detail?: string };
const objects = ["company", "contact", "order", "mail"] as const;
const actions = ["read", "update", "delete", "export"] as const;

function useCopy() {
	const { language } = useLanguage();
	return (key: keyof typeof accessQueryCopy) =>
		accessQueryCopy[key][
			language === "zh" ? 0 : language === "zh-Hant" ? 1 : 2
		];
}

function Picker({
	label,
	placeholder,
	value,
	rows,
	loading,
	error,
	disabled,
	onSelect,
	onSearch,
	onOpen,
}: {
	label: string;
	placeholder: string;
	value: Option | null;
	rows: Option[];
	loading: boolean;
	error: boolean;
	disabled?: boolean;
	onSelect: (option: Option) => void;
	onSearch: (search: string) => void;
	onOpen: (open: boolean) => void;
}) {
	const copy = useCopy();
	const { t } = useLanguage();
	const [open, setOpen] = useState(false);
	const id = useId();
	return (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Popover
				open={open}
				onOpenChange={(next) => {
					setOpen(next);
					onOpen(next);
					if (next) onSearch("");
				}}
			>
				<PopoverTrigger asChild>
					<Button
						id={id}
						variant="outline"
						type="button"
						disabled={disabled}
						className="w-full justify-start"
					>
						<span className="truncate">{value?.label ?? copy("select")}</span>
					</Button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					size="fit"
					className="w-(--radix-popover-trigger-width)"
				>
					<Command shouldFilter={false} label={label}>
						<CommandInput
							aria-label={placeholder}
							placeholder={placeholder}
							onValueChange={onSearch}
							maxLength={200}
						/>
						<CommandList>
							{loading ? (
								<p role="status" className="p-2">
									{t("common.loading")}
								</p>
							) : error ? (
								<p role="alert" className="p-2">
									{copy("error")}
								</p>
							) : (
								<CommandEmpty>{copy("empty")}</CommandEmpty>
							)}
							{!error &&
								rows.map((row) => (
									<CommandItem
										key={row.id}
										value={row.id}
										onSelect={() => {
											onSelect(row);
											setOpen(false);
											onOpen(false);
										}}
									>
										<span className="min-w-0 wrap-anywhere">
											{row.label}
											{row.detail && (
												<span className="block text-muted-foreground">
													{row.detail}
												</span>
											)}
										</span>
									</CommandItem>
								))}
						</CommandList>
					</Command>
				</PopoverContent>
			</Popover>
			{disabled && <FieldDescription>{copy("chooseType")}</FieldDescription>}
		</Field>
	);
}

function operationDetail(object: ObjectType, action: (typeof actions)[number]) {
	if (action === "export")
		return {
			company: "customerExport",
			contact: "contactExport",
			order: "orderExport",
			mail: "mailExport",
		}[object] as keyof typeof accessQueryCopy;
	if (object === "company" && action === "delete") return "recycle";
	if (object === "mail" && action === "update") return "mailUpdate";
	if (object === "mail" && action === "delete") return "mailDelete";
}

export function AccessQueryForm() {
	const copy = useCopy();
	const { t } = useLanguage();
	const trpc = useTRPC();
	const objectId = useId();
	const [member, setMember] = useState<Option | null>(null);
	const [object, setObject] = useState<ObjectType>();
	const [record, setRecord] = useState<Option | null>(null);
	const [memberSearch, setMemberSearch] = useState("");
	const [recordSearch, setRecordSearch] = useState("");
	const [memberOpen, setMemberOpen] = useState(false);
	const [recordOpen, setRecordOpen] = useState(false);
	const [submitted, setSubmitted] = useState<CheckInput | null>(null);
	const members = useQuery(
		trpc.accessQuery.members.queryOptions(
			{ q: useDeferredValue(memberSearch) },
			{ enabled: memberOpen },
		),
	);
	const records = useQuery(
		trpc.accessQuery.records.queryOptions(
			{ object: object ?? "company", q: useDeferredValue(recordSearch) },
			{ enabled: recordOpen && !!object },
		),
	);
	const result = useQuery(
		trpc.accessQuery.check.queryOptions(
			submitted ?? { object: "company", userId: "", recordId: "" },
			{ enabled: !!submitted, staleTime: 0 },
		),
	);
	return (
		<div className="grid min-w-0 gap-4">
			<SettingsNotice>{copy("description")}</SettingsNotice>
			<Card variant="settings">
				<CardContent>
					<form
						className="grid min-w-0 items-start gap-4 sm:grid-cols-3"
						onSubmit={(event) => {
							event.preventDefault();
							if (!member || !object || !record) return;
							if (submitted) void result.refetch();
							else
								setSubmitted({
									object,
									userId: member.id,
									recordId: record.id,
								});
						}}
					>
						<Picker
							label={copy("member")}
							placeholder={copy("memberSearch")}
							value={member}
							rows={members.data ?? []}
							loading={members.isPending}
							error={members.isError}
							onOpen={setMemberOpen}
							onSearch={setMemberSearch}
							onSelect={(value) => {
								setMember(value);
								setSubmitted(null);
							}}
						/>
						<Field>
							<FieldLabel htmlFor={objectId}>{copy("object")}</FieldLabel>
							<Select
								value={object ?? ""}
								onValueChange={(value) => {
									setObject(value as ObjectType);
									setRecord(null);
									setSubmitted(null);
									setRecordSearch("");
									setRecordOpen(false);
								}}
							>
								<SelectTrigger id={objectId} className="w-full">
									<SelectValue placeholder={copy("select")} />
								</SelectTrigger>
								<SelectContent>
									{objects.map((value) => (
										<SelectItem key={value} value={value}>
											{copy(value)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						<Picker
							key={object}
							label={copy("record")}
							placeholder={copy(
								object === "mail" ? "mailSearch" : "recordSearch",
							)}
							value={record}
							rows={records.data ?? []}
							loading={records.isPending}
							error={records.isError}
							onOpen={setRecordOpen}
							onSearch={setRecordSearch}
							disabled={!object}
							onSelect={(value) => {
								setRecord(value);
								setSubmitted(null);
							}}
						/>
						<Button
							type="submit"
							disabled={
								!member ||
								!object ||
								!record ||
								(!!submitted && result.isFetching)
							}
							className="justify-self-start"
						>
							{copy("query")}
						</Button>
					</form>
				</CardContent>
			</Card>
			{submitted && (
				<section aria-label={copy("result")} className="grid min-w-0 gap-2">
					<h2 className="font-medium text-sm">{copy("result")}</h2>
					{result.isFetching ? (
						<p role="status">{t("common.loading")}</p>
					) : result.isError ? (
						<Alert variant="destructive">
							<AlertDescription>{copy("error")}</AlertDescription>
						</Alert>
					) : (
						result.data && (
							<Table density="settings" surface>
								<TableHeader>
									<TableRow>
										<TableHead scope="col">{copy("operation")}</TableHead>
										<TableHead scope="col">{copy("result")}</TableHead>
										<TableHead scope="col">{copy("reason")}</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{actions.map((action) => {
										const item = result.data[action];
										const detail = operationDetail(submitted.object, action);
										return (
											<TableRow key={action}>
												<TableCell className="whitespace-normal">
													{copy(action)}
													{detail && (
														<span className="block text-muted-foreground text-xs">
															{copy(detail)}
														</span>
													)}
												</TableCell>
												<TableCell>
													<Badge
														variant={item.allowed ? "secondary" : "outline"}
													>
														{copy(item.allowed ? "allowed" : "denied")}
													</Badge>
												</TableCell>
												<TableCell className="whitespace-normal">
													{copy(item.reason)}
												</TableCell>
											</TableRow>
										);
									})}
								</TableBody>
							</Table>
						)
					)}
				</section>
			)}
		</div>
	);
}
