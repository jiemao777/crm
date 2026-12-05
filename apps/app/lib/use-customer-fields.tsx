"use client";
import {
	COMPANY_FIELD_CATALOG,
	customerBuiltinValuePresent,
	FIELD_ALIASES,
	type FieldAction,
	type FieldObject,
	fieldAllowed,
	fieldExportKey,
	fieldExportKeys,
} from "@crm/db/customer-field-access";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTRPC } from "@/lib/trpc/client";

export function useCustomerFields(object: FieldObject = "company") {
	const trpc = useTRPC();
	const query = useQuery({
		...trpc.access.myFieldPermissions.queryOptions(),
		staleTime: 30_000,
		refetchInterval: 15000,
	});
	const keyFor = (key: string) =>
		(
			({
				tags: "customerTags",
				groups: "customerGroups",
				source: "leadSource",
				rating: "customerStarRating",
				"contact.phoneCode": "contact.phone",
			}) as Record<string, string>
		)[key] ??
		FIELD_ALIASES[key] ??
		fieldExportKeys(key)[0] ??
		fieldExportKey(key);
	const can = (key: string, action: FieldAction = "read"): boolean => {
		if (!query.data || query.isError) return false;
		if (key === "contact.socialPlatform")
			return ["linkedinUrl", "facebookUrl", "twitterUrl"].some((part) =>
				can(`contact.${part}`, action),
			);
		if (action === "export" && fieldExportKeys(key).length > 1)
			return fieldExportKeys(key).every(
				(part) => can(part, "read") && can(part, "export"),
			);
		const resolved = keyFor(key);
		if (!query.data.fields.some((field) => field.key === resolved)) return true;
		return (
			fieldAllowed(query.data.policy ?? undefined, object, resolved, "read") &&
			fieldAllowed(query.data.policy ?? undefined, object, resolved, action)
		);
	};
	const filterPatch = <T extends Record<string, unknown>>(
		value: T,
		action: FieldAction,
	): T =>
		Object.fromEntries(
			Object.entries(value)
				.filter(([key]) => key === "customFields" || can(key, action))
				.map(([key, data]) =>
					key === "customFields" && data && typeof data === "object"
						? [
								key,
								Object.fromEntries(
									Object.entries(data).filter(([id]) =>
										can(`custom_${id}`, action),
									),
								),
							]
						: [key, data],
				),
		) as T;
	const required = (key: string) =>
		query.data?.builtinRequired?.includes(keyFor(key)) ?? false;
	const missingBuiltin = (
		target: "company" | "contact",
		data: Record<string, unknown>,
	) =>
		COMPANY_FIELD_CATALOG.filter(
			([key]) =>
				key.startsWith("contact.") === (target === "contact") &&
				required(key) &&
				can(key) &&
				!(key === "website"
					? customerBuiltinValuePresent(data.website) ||
						customerBuiltinValuePresent(data.domain)
					: customerBuiltinValuePresent(
							data[target === "contact" ? key.slice(8) : key],
						)),
		);
	return {
		can,
		filterPatch,
		required,
		missingBuiltin,
		pending: query.isPending,
		failed: query.isError,
	};
}
export function CustomerFieldGate({
	children,
	field,
	object = "company",
	action = "update",
}: {
	children: ReactNode;
	field: string;
	object?: FieldObject;
	action?: FieldAction;
}) {
	const policy = useCustomerFields(object);
	if (!policy.can(field)) return null;
	return (
		<fieldset
			className="min-w-0"
			disabled={!policy.can(field, action)}
			onClickCapture={(event) => {
				if (!policy.can(field, action)) {
					event.preventDefault();
					event.stopPropagation();
				}
			}}
		>
			{children}
		</fieldset>
	);
}
