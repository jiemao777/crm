"use client";

import { CustomerRowMenu } from "@crm/ui/components/customer-row-menu";
import { Separator } from "@crm/ui/components/separator";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import { CustomerBulkFollowUp } from "./customer-bulk-follow-up";
import { CustomerComposeButton } from "./customer-compose-button";
import { CustomerFollowButton } from "./customer-follow-button";
import { CustomerGroupMove } from "./customer-group-move";
import { CustomerOwnerTransfer } from "./customer-owner-transfer";
import { CustomerPoolRelease } from "./record-sheet/customer-pool-release";

type CustomerRowActionsProps = {
	id: string;
	name: string;
	followed: boolean;
	recipients: {
		email: string | null;
		name: string | null;
		primary?: boolean;
	}[];
};

export function CustomerRowActions({
	name,
	...actions
}: CustomerRowActionsProps) {
	const { language } = useLanguage();
	return (
		<CustomerRowMenu
			label={`${language === "en" ? "Customer actions" : localizeUiText(language, "客户操作")} · ${name}`}
		>
			<CustomerRowMenuActions {...actions} />
		</CustomerRowMenu>
	);
}

function CustomerRowMenuActions({
	id,
	followed,
	recipients,
}: Omit<CustomerRowActionsProps, "name">) {
	const access = useAccess();
	const record = useRecordAccess("company", id);
	const [pending, setPending] = useState(false);
	const complete = () => setPending(false);
	const read = access.can("company", "read");
	const ownership =
		read &&
		(access.permission?.enabled ||
			["owner", "admin"].includes(access.permission?.systemRole ?? "")) &&
		(access.can("company", "assign") || access.can("company", "reassign"));
	return (
		<>
			{access.can("mail", "create") && (
				<CustomerComposeButton recipients={recipients} />
			)}
			<CustomerBulkFollowUp
				companyIds={[id]}
				disabled={pending}
				onPendingChange={setPending}
				onComplete={complete}
			/>
			<Separator />
			{read && access.can("company", "update") && (
				<CustomerGroupMove
					companyIds={[id]}
					disabled={pending}
					onPendingChange={setPending}
					onComplete={complete}
				/>
			)}
			{ownership && (
				<CustomerOwnerTransfer
					key={access.permission?.userId}
					companyIds={[id]}
					disabled={pending}
					onPendingChange={setPending}
					onComplete={complete}
				/>
			)}
			{read && <CustomerFollowButton id={id} followed={followed} />}
			{record.can("release") && (
				<>
					<Separator />
					<CustomerPoolRelease companyId={id} onReleased={complete} />
				</>
			)}
		</>
	);
}
