"use client";

import OverflowMenuVertical from "@carbon/icons-react/es/OverflowMenuVertical";
import Star from "@carbon/icons-react/es/Star";
import User from "@carbon/icons-react/es/User";
import { Button } from "@crm/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { Icon } from "@crm/ui/components/icon";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export function ContactQuickMenu({
	companyId,
	contactId,
	isPrimary,
	canUpdate,
	disabledReason,
	onOpen,
}: {
	companyId: string;
	contactId: string;
	isPrimary: boolean;
	canUpdate: boolean;
	disabledReason?: string;
	onOpen: () => void;
}) {
	const trpc = useTRPC();
	const cache = useCrmCache();
	const { language } = useLanguage();
	const setPrimary = useMutation(
		trpc.companies.setPrimaryContact.mutationOptions({
			onSuccess: () => cache.company(companyId),
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={localizeUiText(language, "联系人操作", "Contact actions")}
				>
					<Icon icon={OverflowMenuVertical} />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="min-w-44">
				<DropdownMenuItem
					disabled={isPrimary || !canUpdate || setPrimary.isPending}
					title={
						isPrimary
							? localizeUiText(
									language,
									"已经是主要联系人",
									"Already the primary contact",
								)
							: (disabledReason ?? undefined)
					}
					onSelect={() => setPrimary.mutate({ companyId, contactId })}
				>
					<Icon icon={Star} />
					{localizeUiText(language, "设为主要联系人", "Set as primary")}
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={onOpen}>
					<Icon icon={User} />
					{localizeUiText(language, "打开联系人", "Open contact")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
