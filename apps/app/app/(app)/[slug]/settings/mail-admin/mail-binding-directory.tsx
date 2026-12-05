"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import {
	SettingsActionBar,
	SettingsEmpty,
} from "@crm/ui/components/settings-page";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { TablePagination } from "@crm/ui/components/table-pagination";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

export function MailBindingDirectory() {
	const trpc = useTRPC();
	const { language, t } = useLanguage();
	const access = useAccess();
	const workspaceUrl = useWorkspaceUrl();
	const [draft, setDraft] = useState("");
	const [criteria, setCriteria] = useState({ page: 1, q: "" });
	const bindings = useQuery(trpc.mailAdmin.bindings.queryOptions(criteria));
	const data = bindings.data;
	const keys = new Map<string, number>();
	return (
		<div className="grid min-w-0 gap-4">
			<SettingsActionBar>
				<form
					className="flex flex-wrap items-center gap-2"
					onSubmit={(event) => {
						event.preventDefault();
						setCriteria({ page: 1, q: draft.trim() });
					}}
				>
					<Input
						className="min-w-0 flex-1 sm:max-w-72"
						type="search"
						aria-label={t("mailAdmin.bindingSearch")}
						placeholder={t("mailAdmin.bindingSearch")}
						value={draft}
						onChange={(event) => {
							setDraft(event.target.value);
							if (!event.target.value) setCriteria({ page: 1, q: "" });
						}}
						maxLength={200}
					/>
					<Button type="submit">{t("common.search")}</Button>
				</form>
			</SettingsActionBar>
			{bindings.isPending && <p role="status">{t("common.loading")}</p>}
			{bindings.isError && (
				<Alert variant="destructive">
					<AlertDescription>
						{t("mailAdmin.loadBindingsError")}
					</AlertDescription>
					<Button
						variant="outline"
						size="sm"
						onClick={() => void bindings.refetch()}
					>
						{t("common.retry")}
					</Button>
				</Alert>
			)}
			{data && (
				<>
					<Table density="settings" surface>
						<TableHeader>
							<TableRow>
								<TableHead scope="col">{t("mailAdmin.address")}</TableHead>
								<TableHead scope="col">{t("mailAdmin.status")}</TableHead>
								<TableHead scope="col">{t("mailAdmin.owner")}</TableHead>
								<TableHead scope="col">
									{localizeUiText(language, "操作", "Actions")}
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{!data.rows.length && (
								<TableRow>
									<TableCell colSpan={4}>
										<SettingsEmpty>
											{t(
												criteria.q ? "mailAdmin.noResults" : "mailAdmin.empty",
											)}
										</SettingsEmpty>
									</TableCell>
								</TableRow>
							)}
							{data.rows.map(({ email, owner, status, manageAccountId }) => {
								const identity = JSON.stringify([email, owner]);
								const occurrence = (keys.get(identity) ?? 0) + 1;
								keys.set(identity, occurrence);
								return (
									<TableRow key={`${identity}:${occurrence}`}>
										<TableCell className="whitespace-normal wrap-anywhere">
											{email}
										</TableCell>
										<TableCell>
											<Badge
												variant={
													status === "NORMAL" ? "secondary" : "destructive"
												}
											>
												{t(
													status === "NORMAL"
														? "mailAdmin.normal"
														: "mailAdmin.abnormal",
												)}
											</Badge>
										</TableCell>
										<TableCell className="whitespace-normal wrap-anywhere">
											{owner}
										</TableCell>
										<TableCell>
											{manageAccountId &&
											access.can("mail", "read") &&
											access.can("mail", "update") ? (
												<Button asChild variant="outline" size="sm">
													<Link
														href={workspaceUrl(
															`/settings/mail-admin?tab=accounts&manage=${encodeURIComponent(manageAccountId)}`,
														)}
													>
														{localizeUiText(
															language,
															"管理我的邮箱",
															"Manage my mailbox",
														)}
													</Link>
												</Button>
											) : (
												"—"
											)}
										</TableCell>
									</TableRow>
								);
							})}
						</TableBody>
					</Table>
					{data.total > data.pageSize && (
						<TablePagination
							alignment="end"
							variant="pages"
							page={criteria.page}
							total={data.total}
							pageSize={data.pageSize}
							totalPages={Math.ceil(data.total / data.pageSize)}
							onPageChange={(page) => setCriteria({ ...criteria, page })}
							labels={{
								previous: t("common.previous"),
								next: t("common.next"),
								page: t("mailAdmin.page"),
								jump: t("mailAdmin.goTo"),
								total: (total) => t("mailAdmin.count", { total }),
							}}
						/>
					)}
				</>
			)}
		</div>
	);
}
