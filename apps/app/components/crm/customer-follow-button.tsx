"use client";

import Star from "@carbon/icons-react/es/Star";
import StarFilled from "@carbon/icons-react/es/StarFilled";
import { Button } from "@crm/ui/components/button";
import { CustomerFollowToggle } from "@crm/ui/components/customer-follow-toggle";
import { Icon } from "@crm/ui/components/icon";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export function CustomerFollowButton({
	id,
	followed,
	icon = false,
	persistent = false,
}: {
	id: string;
	followed: boolean;
	icon?: boolean;
	persistent?: boolean;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [error, setError] = useState<string | null>(null);
	const follow = useMutation(
		trpc.companies.setFollow.mutationOptions({
			onSuccess: () =>
				client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
		}),
	);
	const label = followed
		? zh
			? localizeUiText(language, "取消关注")
			: "Unfollow"
		: zh
			? localizeUiText(language, "关注")
			: "Follow";
	const props = {
		"aria-label": label,
		"aria-pressed": followed,
		disabled: follow.isPending,
		onClick: async (event: React.MouseEvent<HTMLButtonElement>) => {
			event.stopPropagation();
			setError(null);
			try {
				await follow.mutateAsync({ id, followed: !followed });
			} catch (failure) {
				setError(failure instanceof Error ? failure.message : String(failure));
			}
		},
	};
	return (
		<>
			{icon ? (
				<CustomerFollowToggle
					{...props}
					followed={followed}
					persistent={persistent}
				/>
			) : (
				<Button {...props} variant="outline" size="sm">
					<Icon icon={followed ? StarFilled : Star} />
					{label}
				</Button>
			)}
			{error && <p role="alert">{error}</p>}
		</>
	);
}
