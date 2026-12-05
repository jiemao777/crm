"use client";

import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

export function ZohoConnection() {
	const { t } = useLanguage();
	const workspaceUrl = useWorkspaceUrl();

	return (
		<Card>
			<CardHeader>
				<CardTitle>Zoho Mail</CardTitle>
				<CardDescription>
					{t("mail.mailboxSettingsDescription")}
				</CardDescription>
			</CardHeader>
			<CardFooter>
				<Button asChild>
					<Link href={workspaceUrl("/settings/mail-accounts")}>
						{t("mail.manageMailbox")}
					</Link>
				</Button>
			</CardFooter>
		</Card>
	);
}
