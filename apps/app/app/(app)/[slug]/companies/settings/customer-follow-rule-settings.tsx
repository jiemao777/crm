"use client";

import { grantScopes } from "@crm/db/access-policy";
import {
	CUSTOMER_CONTACT_EVENTS,
	CUSTOMER_FOLLOW_EVENT_LABELS,
	CUSTOMER_FOLLOW_UP_EVENTS,
} from "@crm/db/customer-follow-rules";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { SettingsActionBar } from "@crm/ui/components/settings-page";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";

type Settings = RouterOutputs["customerSettings"]["followRuleSettings"];

export function CustomerFollowRuleSettings() {
	const access = useAccess();
	const permission = access.permission;
	const privileged =
		!!permission && ["owner", "admin"].includes(permission.systemRole);
	const read =
		!!permission &&
		(privileged ||
			(permission.enabled &&
				grantScopes(permission.grants, "settings", "read").includes("all")));
	const manage =
		!!permission &&
		(privileged ||
			(permission.enabled &&
				grantScopes(permission.grants, "settings", "manage_customer").includes(
					"all",
				)));
	if (access.pending) return <p>正在读取权限…</p>;
	if (!read)
		return (
			<Alert>
				<AlertDescription>
					{access.reason || "没有客户跟进规则读取权限"}
				</AlertDescription>
				<Button variant="outline" onClick={() => void access.retry()}>
					重试
				</Button>
			</Alert>
		);
	return <FollowRules key={JSON.stringify(permission)} manage={manage} />;
}

function FollowRules({ manage }: { manage: boolean }) {
	const trpc = useTRPC();
	const query = useQuery(
		trpc.customerSettings.followRuleSettings.queryOptions(),
	);
	if (query.isPending) return <p>正在读取跟进规则…</p>;
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>{query.error.message}</AlertDescription>
				<Button
					variant="outline"
					disabled={query.isFetching}
					onClick={() => void query.refetch()}
				>
					重试
				</Button>
			</Alert>
		);
	return (
		<>
			<RuleSection
				key={`contact-${query.data.contact?.version ?? 0}`}
				section="CONTACT"
				row={query.data.contact}
				manage={manage}
			/>
			<RuleSection
				key={`follow-${query.data.followUp?.version ?? 0}`}
				section="FOLLOW_UP"
				row={query.data.followUp}
				manage={manage}
			/>
		</>
	);
}

function RuleSection({
	section,
	row,
	manage,
}: {
	section: "CONTACT" | "FOLLOW_UP";
	row: Settings["contact"];
	manage: boolean;
}) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const w = (cn: string, en: string) => (zh ? cn : en);
	const trpc = useTRPC();
	const client = useQueryClient();
	const save = useMutation(
		trpc.customerSettings.saveFollowRuleSettings.mutationOptions(),
	);
	const [editing, setEditing] = useState(false);
	const [selected, setSelected] = useState<string[]>(row?.events ?? []);
	const [error, setError] = useState<string | null>(null);
	const [working, setWorking] = useState(false);
	const lock = useRef(false);
	const id = useId();
	const events =
		section === "CONTACT" ? CUSTOMER_CONTACT_EVENTS : CUSTOMER_FOLLOW_UP_EVENTS;
	const submit = async () => {
		if (!manage || !editing || lock.current) return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			const result = await save.mutateAsync(
				section === "CONTACT"
					? {
							section,
							version: row?.version ?? 1,
							events: CUSTOMER_CONTACT_EVENTS.filter((event) =>
								selected.includes(event),
							),
						}
					: {
							section,
							version: row?.version ?? 1,
							events: CUSTOMER_FOLLOW_UP_EVENTS.filter((event) =>
								selected.includes(event),
							),
						},
			);
			client.setQueryData(
				trpc.customerSettings.followRuleSettings.queryKey(),
				(previous: Settings | undefined) =>
					previous
						? {
								...previous,
								[section === "CONTACT" ? "contact" : "followUp"]: result,
							}
						: previous,
			);
			setEditing(false);
			await client.invalidateQueries({
				queryKey: trpc.customerSettings.followRuleSettings.pathKey(),
			});
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			lock.current = false;
			setWorking(false);
		}
	};
	return (
		<section className="grid min-w-0 gap-4">
			<SettingsActionBar>
				<h2>
					{section === "CONTACT"
						? w("联系规则", "Contact rules")
						: w("跟进规则", "Follow-up rules")}
				</h2>
				<p className="text-muted-foreground">
					{section === "CONTACT"
						? w(
								"设置哪些行为计入客户联系，影响客户联系时间及公海回收判断。",
								"Choose activities used for customer contact and public pool rules.",
							)
						: w(
								"设置哪些行为计入客户跟进，供跟进任务判断使用。",
								"Choose activities used to evaluate customer follow-up tasks.",
							)}
				</p>
				{!row && (
					<p className="text-muted-foreground">
						{w(
							"尚未配置，请选择后保存。",
							"Choose activities and save to configure this section.",
						)}
					</p>
				)}
			</SettingsActionBar>
			{error && (
				<Alert>
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			)}
			<FieldGroup>
				{events.map((event) => (
					<Field key={event} orientation="horizontal">
						<Checkbox
							id={`${id}-${event}`}
							checked={selected.includes(event)}
							disabled={!manage || !editing || working}
							onCheckedChange={(checked) =>
								setSelected((current) =>
									checked === true
										? [...new Set([...current, event])]
										: current.filter((value) => value !== event),
								)
							}
						/>
						<FieldLabel htmlFor={`${id}-${event}`}>
							{CUSTOMER_FOLLOW_EVENT_LABELS[event][zh ? "zh" : "en"]}
						</FieldLabel>
					</Field>
				))}
			</FieldGroup>
			{editing ? (
				<>
					<Button disabled={working} onClick={() => void submit()}>
						{w("保存", "Save")}
					</Button>
					<Button
						variant="outline"
						disabled={working}
						onClick={() => {
							setSelected(row?.events ?? []);
							setError(null);
							setEditing(false);
						}}
					>
						{w("取消", "Cancel")}
					</Button>
				</>
			) : (
				<Button
					variant="outline"
					disabled={!manage || working}
					onClick={() => {
						setSelected(row?.events ?? []);
						setError(null);
						setEditing(true);
					}}
				>
					{w("编辑", "Edit")}
				</Button>
			)}
		</section>
	);
}
