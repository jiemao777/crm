"use client";

import { Alert, AlertDescription, AlertTitle } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import WorkspaceLoading from "../loading";
import { CompaniesTable } from "./companies-table";
import { CreateCompanyActions } from "./create-company-actions";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function CompaniesClient({
	input,
}: {
	input: RouterInputs["companies"]["list"];
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const companies = useQuery(trpc.companies.list.queryOptions(input));
	const fields = useQuery(trpc.access.myFieldPermissions.queryOptions());
	const ready = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
	if (ready && fields.isError) {
		const missing = fields.error.data?.code === "NOT_FOUND";
		return (
			<Alert>
				<AlertTitle>
					{localizeUiText(language, "客户列表", "Customer list")}
				</AlertTitle>
				<AlertDescription>
					{missing
						? localizeUiText(
								language,
								"此版本的服务尚未提供客户字段权限，暂时无法显示列表。",
								"This server version does not provide the field permissions required to display customers.",
							)
						: localizeUiText(
								language,
								"暂时无法读取客户字段权限。",
								"Customer field permissions are temporarily unavailable.",
							)}
					{!missing && (
						<Button
							size="sm"
							variant="outline"
							onClick={() => void fields.refetch()}
						>
							{localizeUiText(language, "重试", "Retry")}
						</Button>
					)}
				</AlertDescription>
			</Alert>
		);
	}
	return ready && !companies.isPending && !fields.isPending ? (
		<CompaniesTable headerActions={<CreateCompanyActions />} />
	) : (
		<WorkspaceLoading />
	);
}
