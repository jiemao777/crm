"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef } from "react";
import { toast } from "sonner";
import {
	type CustomerListPreference,
	type CustomerListPreferencePatch,
	CustomerListPreferenceQueue,
} from "./customer-list-preference-queue";
import { useLanguage } from "./i18n";
import { useTRPC } from "./trpc/client";
import { useAccess } from "./use-access";
export function useCustomerListPreference(view: string, enabled: boolean) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const uiLanguage = useRef(language);
	uiLanguage.current = language;
	const actor = useAccess().permission?.userId;
	const allowed = useRef({ enabled, actor });
	allowed.current = { enabled, actor };
	const options = trpc.companies.listPreference.queryOptions({ view });
	const queryKey = useMemo(
		() => trpc.companies.listPreference.queryKey({ view }),
		[trpc, view],
	);
	const query = useQuery({ ...options, enabled, staleTime: 60_000 });
	const mutation = useMutation(
		trpc.companies.saveListPreference.mutationOptions(),
	);
	const queue = useMemo(
		() =>
			new CustomerListPreferenceQueue({
				read: () => client.getQueryData(queryKey),
				write: (value) => {
					if (allowed.current.enabled && allowed.current.actor === actor)
						client.setQueryData(queryKey, value);
				},
				save: (value) =>
					mutation.mutateAsync({
						...value,
						hiddenColumns: value.hiddenColumns ?? [],
					}),
				allowed: () =>
					allowed.current.enabled && allowed.current.actor === actor,
				failed: () => {
					toast.error(
						uiLanguage.current === "zh"
							? "列设置未保存，已重新读取"
							: "Column settings were not saved and have been reloaded",
					);
					void client.invalidateQueries({ queryKey });
				},
			}),
		[client, queryKey, actor, mutation.mutateAsync],
	);
	return {
		data: enabled && query.isSuccess ? query.data : null,
		error: query.error,
		store: (
			patch:
				| CustomerListPreferencePatch
				| ((current: CustomerListPreference) => CustomerListPreferencePatch),
		) => enabled && query.isSuccess && queue.enqueue(patch),
	};
}
