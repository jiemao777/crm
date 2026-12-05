"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export type PoolMemberSelection = { id: string; name: string };

export function CustomerPoolMemberPicker({
	value,
	onChange,
	disabled,
	read,
}: {
	value: PoolMemberSelection[];
	onChange: (members: PoolMemberSelection[]) => void;
	disabled: boolean;
	read: boolean;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [q, setQ] = useState("");
	const [page, setPage] = useState(1);
	const latest = useRef(value);
	latest.current = value;
	const commit = (next: PoolMemberSelection[]) => {
		latest.current = next;
		onChange(next);
	};
	const query = useQuery({
		...trpc.customerSettings.poolMembers.queryOptions({
			q,
			page,
			pageSize: 20,
		}),
		enabled: read,
	});
	return (
		<FieldGroup>
			<Field>
				<FieldLabel htmlFor={id}>
					{zh ? localizeUiText(language, "搜索成员") : "Search members"}
				</FieldLabel>
				<Input
					id={id}
					value={q}
					maxLength={50}
					disabled={disabled || !read}
					onChange={(event) => {
						setQ(event.target.value);
						setPage(1);
					}}
				/>
			</Field>
			{!read ? (
				<Alert>
					<AlertDescription>
						{zh
							? localizeUiText(language, "没有读取成员的权限")
							: "You cannot read members"}
					</AlertDescription>
				</Alert>
			) : query.isError ? (
				<Alert variant="destructive">
					<AlertDescription>{query.error.message}</AlertDescription>
					<Button
						type="button"
						variant="outline"
						disabled={disabled || query.isFetching}
						onClick={() => {
							void query.refetch();
						}}
					>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			) : query.isPending ? (
				<p>
					{zh ? localizeUiText(language, "正在加载成员…") : "Loading members…"}
				</p>
			) : (
				<>
					{query.data.rows.map((member) => {
						const checked = value.some((entry) => entry.id === member.id);
						return (
							<Field key={member.id} orientation="horizontal">
								<Checkbox
									id={`${id}-${member.id}`}
									checked={checked}
									disabled={
										disabled || (!checked && latest.current.length >= 200)
									}
									onCheckedChange={(next) => {
										if (disabled) return;
										const current = latest.current;
										if (
											next === true &&
											!current.some((entry) => entry.id === member.id) &&
											current.length < 200
										)
											commit([...current, member]);
										if (next === false && checked)
											commit(current.filter((entry) => entry.id !== member.id));
									}}
								/>
								<FieldLabel htmlFor={`${id}-${member.id}`}>
									{member.name}
								</FieldLabel>
							</Field>
						);
					})}
					{query.data.rows.length === 0 && (
						<p>
							{zh
								? localizeUiText(language, "没有匹配的成员")
								: "No matching members"}
						</p>
					)}
					{query.data.total > 20 && (
						<Field orientation="horizontal">
							<Button
								type="button"
								variant="outline"
								disabled={disabled || page <= 1}
								onClick={() => setPage((current) => current - 1)}
							>
								{zh ? localizeUiText(language, "上一页") : "Previous"}
							</Button>
							<span>
								{page} / {Math.max(1, Math.ceil(query.data.total / 20))}
							</span>
							<Button
								type="button"
								variant="outline"
								disabled={disabled || page * 20 >= query.data.total}
								onClick={() => setPage((current) => current + 1)}
							>
								{zh ? localizeUiText(language, "下一页") : "Next"}
							</Button>
						</Field>
					)}
				</>
			)}
			{value.length > 0 && (
				<FieldGroup>
					<p>
						{zh
							? localizeUiText(language, {
									parts: ["已选择 ", " 位成员"],
									values: [value.length],
								})
							: `${value.length} members selected`}
					</p>
					{value.map((member) => (
						<Field key={member.id} orientation="horizontal">
							<span>{member.name}</span>
							<Button
								type="button"
								variant="ghost"
								disabled={disabled || !read}
								aria-label={
									zh
										? localizeUiText(language, {
												parts: ["移除 ", ""],
												values: [member.name],
											})
										: `Remove ${member.name}`
								}
								onClick={() =>
									commit(
										latest.current.filter((entry) => entry.id !== member.id),
									)
								}
							>
								{zh ? localizeUiText(language, "移除") : "Remove"}
							</Button>
						</Field>
					))}
				</FieldGroup>
			)}
		</FieldGroup>
	);
}
