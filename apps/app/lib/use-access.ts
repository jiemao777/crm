"use client";

import {
	type AccessAction,
	type AccessResource,
	grantScopes,
	isSupplierAccessResource,
} from "@crm/db/access-policy";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "./trpc/client";

export function useAccess() {
	const trpc = useTRPC();
	const permission = useQuery({
		...trpc.access.me.queryOptions(),
		staleTime: 30_000,
		refetchInterval: 15000,
	});
	function can(resource: AccessResource, action: AccessAction) {
		return (
			!permission.isError &&
			!!permission.data &&
			((!permission.data.enabled &&
				!isSupplierAccessResource(resource) &&
				resource !== "purchase_order" &&
				resource !== "shipment" &&
				resource !== "logistics" &&
				resource !== "payment_request" &&
				resource !== "supplier_payment" &&
				resource !== "receipt" &&
				resource !== "finance_report" &&
				resource !== "website_inquiry" &&
				action !== "approve" &&
				action !== "track" &&
				action !== "use_company_seal" &&
				action !== "manage_recycle_bin" &&
				action !== "duplicate_search" &&
				action !== "merge" &&
				action !== "cancel_following" &&
				action !== "remove_follower") ||
				grantScopes(permission.data.grants, resource, action).length > 0)
		);
	}
	return {
		can,
		pending: permission.isPending,
		reason: permission.isPending
			? "正在读取权限"
			: permission.isError
				? "权限读取失败，请重试"
				: "当前角色没有此操作权限",
		permission: permission.isError ? undefined : permission.data,
		retry: permission.refetch,
	};
}

export function customerTaskRuleAccess(
	permission: ReturnType<typeof useAccess>["permission"],
) {
	const privileged =
		!!permission && ["owner", "admin"].includes(permission.systemRole);
	const allowed = (action: "read" | "manage_customer") =>
		privileged ||
		(!!permission?.enabled &&
			grantScopes(permission.grants, "settings", action).includes("all"));
	return { read: allowed("read"), manage: allowed("manage_customer") };
}

export function useRecordAccess(
	resource: "company" | "contact",
	recordId: string,
	enabled = true,
) {
	const trpc = useTRPC();
	const query = useQuery({
		...trpc.access.recordPermissions.queryOptions({ resource, recordId }),
		enabled,
		staleTime: 0,
		refetchInterval: 15000,
	});
	return {
		pending: enabled && query.isPending,
		can: (
			action:
				| "read"
				| "update"
				| "delete"
				| "assign"
				| "share"
				| "release"
				| "download"
				| "delete_document"
				| "merge"
				| "cancel_following"
				| "remove_follower",
		) => !query.isError && query.data?.[action] === true,
		reason: query.isPending
			? "正在读取权限"
			: query.isError
				? "记录权限读取失败，请重试"
				: "当前角色没有此记录的操作权限",
	};
}
