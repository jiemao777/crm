"use client";

import { OPTIONAL_MENU_ITEMS, type OptionalMenuItem } from "@crm/db/workspace";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardAction,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Spinner } from "@crm/ui/components/spinner";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

const LABELS: Record<OptionalMenuItem, TranslationKey> = {
	purchaseOrders: "nav.purchaseOrders",
	shipments: "nav.shipments",
	payables: "nav.payables",
};

export function MenuSettings() {
	const { language, t } = useLanguage();
	const trpc = useTRPC();
	const cache = useCrmCache();
	const id = useId();
	const workspace = useQuery(trpc.workspace.get.queryOptions());
	const [draft, setDraft] = useState<OptionalMenuItem[] | null>(null);
	const save = useMutation(
		trpc.workspace.setMenuItems.mutationOptions({
			onSuccess: async () => {
				await cache.workspace();
				setDraft(null);
				toast.success(
					localizeUiText(language, "菜单显示已保存", "Menu items saved"),
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	if (!workspace.data) return null;

	const { menuItems, viewerRole } = workspace.data;
	const canManage = viewerRole === "owner" || viewerRole === "admin";
	const selected = draft ?? menuItems;
	const dirty = OPTIONAL_MENU_ITEMS.some(
		(item) => selected.includes(item) !== menuItems.includes(item),
	);

	return (
		<Card variant="settings">
			<CardHeader>
				<CardTitle>
					{localizeUiText(language, "菜单显示", "Menu items")}
				</CardTitle>
				<CardDescription>
					{localizeUiText(
						language,
						"勾选后，这些项目会出现在所有成员左侧的「采购物流」菜单里；取消勾选只是隐藏入口，数据不受影响。",
						"Ticked items appear under Procurement for every member. Unticking only hides the entry; no data changes.",
					)}
				</CardDescription>
				<CardAction>
					<Button
						disabled={!canManage || !dirty || save.isPending}
						onClick={() => save.mutate({ items: selected })}
					>
						{save.isPending ? <Spinner data-icon="inline-start" /> : null}
						{t("common.save")}
					</Button>
				</CardAction>
			</CardHeader>
			<CardContent>
				<FieldGroup>
					{OPTIONAL_MENU_ITEMS.map((item) => (
						<Field key={item} orientation="horizontal">
							<Checkbox
								id={`${id}-${item}`}
								checked={selected.includes(item)}
								disabled={!canManage || save.isPending}
								onCheckedChange={(checked) =>
									setDraft(
										checked === true
											? [...selected, item]
											: selected.filter((entry) => entry !== item),
									)
								}
							/>
							<FieldLabel htmlFor={`${id}-${item}`}>
								{t(LABELS[item])}
							</FieldLabel>
						</Field>
					))}
				</FieldGroup>
				<p role="status" className="text-muted-foreground text-xs">
					{canManage
						? dirty
							? localizeUiText(
									language,
									"有未保存的修改，点击右上角「保存」后生效。",
									"You have unsaved changes.",
								)
							: null
						: t("settings.adminOnly")}
				</p>
			</CardContent>
		</Card>
	);
}
