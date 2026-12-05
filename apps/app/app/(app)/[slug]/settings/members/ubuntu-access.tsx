"use client";

import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

type Entry = {
	id: string;
	userId: string;
	email: string;
	externalAccessAllowed: boolean;
};
const path = "/api/pangoo-external-access";
async function call(input?: object) {
	const res = await fetch(path, {
		method: input ? "POST" : "GET",
		cache: "no-store",
		...(input && {
			headers: { "content-type": "application/json" },
			body: JSON.stringify(input),
		}),
	});
	const data = await res.json();
	if (!res.ok && !(res.status === 401 && !input))
		throw Error(data.error ?? "请重新验证 Ubuntu 管理员账号");
	return data as { members?: Entry[]; loginRequired?: boolean };
}
export function useUbuntuAccess(enabled: boolean, viewerId?: string) {
	const { language } = useLanguage();
	const label = (zh: string, en: string) => localizeUiText(language, zh, en);
	const cache = useQueryClient();
	const key = ["pangoo-ubuntu-external-access", viewerId] as const;
	const [password, setPassword] = useState("");
	const list = useQuery({
		queryKey: key,
		queryFn: () => call(),
		enabled: enabled && !!viewerId,
		retry: false,
		staleTime: 0,
		refetchInterval: 30000,
	});
	const save = useMutation({
		mutationFn: call,
		onSuccess: async (_, input) => {
			setPassword("");
			await cache.invalidateQueries({ queryKey: key });
			if (input && "enabled" in input)
				toast.success(
					label("Ubuntu 外网访问权限已更新", "Ubuntu external access updated"),
				);
		},
		onError: async (error) => {
			setPassword("");
			toast.error(error.message);
			await cache.invalidateQueries({ queryKey: key });
		},
	});
	const entries = new Map(
		list.isError
			? []
			: list.data?.members?.map((m) => [m.email.toLowerCase(), m] as const),
	);
	const panel = !enabled ? null : list.isError ? (
		<div role="alert" className="flex items-center gap-2 text-sm">
			{list.error.message}
			<Button variant="outline" size="sm" onClick={() => void list.refetch()}>
				{label("重试", "Retry")}
			</Button>
		</div>
	) : list.data?.loginRequired ? (
		<form
			className="flex flex-wrap items-center gap-2 py-2"
			onSubmit={(e) => {
				e.preventDefault();
				save.mutate({ action: "login", password });
			}}
		>
			<label className="text-sm" htmlFor="ubuntu-admin-password">
				{label(
					"验证本人 Ubuntu 管理员密码后管理外网访问",
					"Enter your Ubuntu administrator password to manage external access",
				)}
			</label>
			<Input
				className="max-w-48"
				type="password"
				id="ubuntu-admin-password"
				autoComplete="current-password"
				required
				value={password}
				onChange={(e) => setPassword(e.target.value)}
			/>
			<Button size="sm" disabled={save.isPending} type="submit">
				{label("验证", "Verify")}
			</Button>
		</form>
	) : null;
	return {
		entries,
		panel,
		pending: save.isPending,
		change: (id: string, value: boolean) =>
			save.mutate({ memberId: id, enabled: value }),
	};
}
