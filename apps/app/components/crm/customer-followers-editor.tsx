"use client";

import {
	CustomerCellEditScope,
	CustomerCellEditTrigger,
} from "@crm/ui/components/customer-cell-edit";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { Spinner } from "@crm/ui/components/spinner";
import { useState } from "react";
import {
	CustomerOwnerOptions,
	useCustomerOwnerAccess,
	useCustomerOwnerSave,
} from "@/components/crm/customer-owner-editor";
import {
	CustomerShareFollowing,
	useCustomerShareAllowed,
} from "@/components/crm/customer-share-following";
import { useLanguage } from "@/lib/i18n";
import type { Language } from "@/lib/i18n-core";
import { localizeUiText } from "@/lib/ui-text";

type Person = { id: string; name: string };

export function customerFollowerNames(followers: Person[], language: Language) {
	return followers
		.map((person) => person.name)
		.join(language === "en" ? ", " : "、");
}

export function CustomerFollowersEditor({
	companyId,
	owner,
	followers,
	isLead,
}: {
	companyId: string;
	owner: Person | null;
	followers: Person[];
	isLead: boolean;
}) {
	const { language } = useLanguage();
	const canAssign = useCustomerOwnerAccess(companyId);
	const canShare = useCustomerShareAllowed(companyId, isLead);
	const save = useCustomerOwnerSave(companyId);
	const [open, setOpen] = useState(false);
	const [shareSession, setShareSession] = useState(0);
	const [shareOpen, setShareOpen] = useState(false);
	const names = customerFollowerNames(followers, language);
	const label = localizeUiText(language, "编辑跟进人", "Edit followers");
	const editable = canAssign || canShare;
	return (
		<CustomerCellEditScope>
			<DropdownMenu open={open} onOpenChange={setOpen}>
				<DropdownMenuTrigger asChild disabled={!editable || save.isPending}>
					<CustomerCellEditTrigger
						label={label}
						title={names || label}
						disabled={!editable || save.isPending}
					>
						{save.isPending ? <Spinner /> : names || "—"}
					</CustomerCellEditTrigger>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="w-56">
					<DropdownMenuLabel>
						{localizeUiText(language, "跟进人", "Followers")}
					</DropdownMenuLabel>
					<DropdownMenuItem
						disabled={!canShare}
						onSelect={() => {
							setShareSession((value) => value + 1);
							setTimeout(() => setShareOpen(true));
						}}
					>
						{localizeUiText(
							language,
							"添加跟进人（共享客户）",
							"Add follower (share customer)",
						)}
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuSub>
						<DropdownMenuSubTrigger disabled={!canAssign}>
							{localizeUiText(language, "修改负责人", "Change owner")}
						</DropdownMenuSubTrigger>
						<DropdownMenuSubContent className="w-56">
							<CustomerOwnerOptions
								owner={owner}
								open={open && canAssign}
								onSelect={(ownerId) => {
									setOpen(false);
									save.mutate({ id: companyId, data: { ownerId } });
								}}
							/>
						</DropdownMenuSubContent>
					</DropdownMenuSub>
				</DropdownMenuContent>
			</DropdownMenu>
			{shareSession > 0 ? (
				<CustomerShareFollowing
					key={shareSession}
					companyId={companyId}
					isLead={isLead}
					open={shareOpen}
					onOpenChange={setShareOpen}
				/>
			) : null}
		</CustomerCellEditScope>
	);
}
