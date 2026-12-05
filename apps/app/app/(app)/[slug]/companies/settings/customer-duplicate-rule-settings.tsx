"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CustomerDuplicateSettings } from "@/components/crm/customer-duplicate-settings";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";

export function CustomerDuplicateRuleSettings({
	scenario,
}: {
	scenario?: "CUSTOMER" | "LEAD";
}) {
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
				grantScopes(permission.grants, "settings", "manage_duplicate").includes(
					"all",
				)));
	if (access.pending) return <p>正在读取权限…</p>;
	if (!read)
		return (
			<Alert>
				<AlertDescription>
					{access.reason || "没有客户判重设置读取权限"}
				</AlertDescription>
				<Button variant="outline" onClick={() => void access.retry()}>
					重试
				</Button>
			</Alert>
		);
	return (
		<DuplicateRules
			key={JSON.stringify(permission)}
			manage={manage}
			scenario={scenario}
		/>
	);
}

function DuplicateRules({
	manage,
	scenario,
}: {
	manage: boolean;
	scenario?: "CUSTOMER" | "LEAD";
}) {
	const trpc = useTRPC();
	const settings = useQuery(trpc.customerDuplicate.settings.queryOptions());
	const save = useMutation(trpc.customerDuplicate.save.mutationOptions());
	if (settings.isPending) return <p>正在读取判重设置…</p>;
	if (settings.isError)
		return (
			<Alert>
				<AlertDescription>{settings.error.message}</AlertDescription>
				<Button
					variant="outline"
					disabled={settings.isFetching}
					onClick={() => void settings.refetch()}
				>
					重新加载
				</Button>
			</Alert>
		);
	const policies = settings.data.filter(
		(policy) => !scenario || policy.scenario === scenario,
	);
	if (scenario && policies.length === 0)
		return (
			<p role="status">
				{scenario === "CUSTOMER" ? "暂无客户判重规则。" : "暂无线索判重规则。"}
			</p>
		);
	return (
		<>
			{policies.map((policy) => (
				<CustomerDuplicateSettings
					key={`${policy.scenario}:${policy.version}`}
					policy={policy}
					matrix={scenario === "CUSTOMER"}
					canManage={manage}
					onSave={async (input) => {
						try {
							const result = await save.mutateAsync(input);
							await settings.refetch();
							return result;
						} catch (error) {
							toast.error(
								error instanceof Error ? error.message : String(error),
							);
							await settings.refetch();
							throw error;
						}
					}}
				/>
			))}
		</>
	);
}
