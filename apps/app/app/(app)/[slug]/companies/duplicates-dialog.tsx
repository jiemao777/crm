"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { Spinner } from "@crm/ui/components/spinner";
import { cn } from "@crm/ui/lib/utils";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
	customerDetailMergeGroups,
	customerMergeKeepId,
} from "@/lib/customer-detail-merge";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { MergeReview } from "./merge-review";

export function DuplicatesDialog({
	companyId,
	label,
}: {
	companyId?: string;
	label?: string;
} = {}) {
	const { t, language } = useLanguage();
	const trpc = useTRPC();
	const cache = useCrmCache();
	const access = useAccess();
	const [open, setOpen] = useState(false);
	const [keepByRoot, setKeepByRoot] = useState<Record<string, string>>({});
	const [merging, setMerging] = useState<string | null>(null);
	const [review, setReview] = useState<{
		keepId: string;
		mergeIds: string[];
	} | null>(null);

	const duplicates = useQuery({
		...trpc.companies.duplicates.queryOptions(),
		enabled: open,
	});

	const groups = customerDetailMergeGroups(duplicates.data ?? [], companyId);
	const memberIds = [
		...new Set(
			groups.flatMap((group) => group.members.map((member) => member.id)),
		),
	];
	const permissions = useQueries({
		queries: memberIds.map((recordId) => ({
			...trpc.access.recordPermissions.queryOptions({
				resource: "company",
				recordId,
			}),
			enabled: open,
			staleTime: 0,
			refetchInterval: 15000,
		})),
	});
	const canMergeMember = (id: string) => {
		const index = memberIds.indexOf(id);
		return (
			index >= 0 &&
			!permissions[index]?.isError &&
			permissions[index]?.data?.read === true &&
			permissions[index]?.data?.merge === true
		);
	};

	const mergeGroup = async (
		root: string,
		members: { id: string; name: string }[],
	) => {
		const keepId = customerMergeKeepId(members, keepByRoot[root], companyId);
		if (
			!keepId ||
			!access.can("company", "merge") ||
			!members.every((member) => canMergeMember(member.id))
		)
			return;
		setMerging(root);
		const mergeIds = members
			.filter((member) => member.id !== keepId)
			.map((member) => member.id);
		if (mergeIds.length) setReview({ keepId, mergeIds });
		setMerging(null);
	};

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (merging !== null) return;
				setOpen(next);
				if (!next) setReview(null);
			}}
		>
			<DialogTrigger asChild>
				<Button variant="outline" size="sm">
					{label ?? t("company.findDuplicates")}
				</Button>
			</DialogTrigger>
			<DialogContent className="max-w-xl">
				<DialogHeader>
					<DialogTitle>{t("company.duplicatesTitle")}</DialogTitle>
					<DialogDescription>
						{companyId
							? language === "en"
								? "Only detected duplicate groups containing this customer are shown. This customer is retained; review the field choices before confirming."
								: language === "zh-Hant"
									? "僅顯示包含目前客戶的疑似重複組，保留目前客戶；確認前請核對各欄位。"
									: "仅显示包含当前客户的疑似重复组，保留当前客户；确认前请核对各字段。"
							: t("company.duplicatesDescription")}
					</DialogDescription>
				</DialogHeader>
				{review ? (
					<MergeReview
						key={`${review.keepId}:${review.mergeIds.join(":")}`}
						{...review}
						onBusy={(busy) => setMerging(busy ? review.keepId : null)}
						allowed={
							access.can("company", "merge") &&
							canMergeMember(review.keepId) &&
							review.mergeIds.every(canMergeMember)
						}
						onCancel={() => setReview(null)}
						onDone={async () => {
							setReview(null);
							await cache.company();
							await duplicates.refetch();
						}}
					/>
				) : duplicates.isPending ? (
					<div className="flex justify-center py-8">
						<Spinner />
					</div>
				) : duplicates.isError ? (
					<div role="alert">
						<p>{duplicates.error.message}</p>
						<Button
							variant="outline"
							disabled={duplicates.isFetching}
							onClick={() => void duplicates.refetch()}
						>
							{language === "en"
								? "Retry"
								: language === "zh-Hant"
									? "重試"
									: "重试"}
						</Button>
					</div>
				) : groups.length === 0 ? (
					<p className="py-6 text-center text-muted-foreground text-sm">
						{t("company.noDuplicates")}
					</p>
				) : (
					<div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
						{groups.map((group) => {
							const keepId = customerMergeKeepId(
								group.members,
								keepByRoot[group.root],
								companyId,
							);
							return (
								<div key={group.root} className="rounded-lg border p-3">
									<p className="mb-2 font-medium text-muted-foreground text-xs">
										{group.root}
									</p>
									<div className="flex flex-col gap-1">
										{group.members.map((member) => (
											<label
												key={member.id}
												className={cn(
													"flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-sm",
													member.id === keepId
														? "border-primary"
														: "border-transparent",
												)}
											>
												<input
													type="radio"
													name={`keep-${group.root}`}
													checked={member.id === keepId}
													disabled={companyId !== undefined}
													onChange={() =>
														setKeepByRoot((current) => ({
															...current,
															[group.root]: member.id,
														}))
													}
												/>
												<span className="min-w-0 flex-1 truncate font-medium">
													{member.name}
												</span>
												<span className="text-muted-foreground text-xs">
													{member.domain}
												</span>
												<span className="shrink-0 text-muted-foreground text-xs tabular-nums">
													{t("company.recordsCount", {
														count: member.records,
													})}
												</span>
											</label>
										))}
									</div>
									<div className="mt-2 flex justify-end">
										<Button
											size="sm"
											disabled={
												merging !== null ||
												!access.can("company", "merge") ||
												!group.members.every((member) =>
													canMergeMember(member.id),
												)
											}
											onClick={() => void mergeGroup(group.root, group.members)}
										>
											{merging === group.root ? (
												<Spinner data-icon="inline-start" />
											) : null}
											{t("company.mergeOthers")}
										</Button>
									</div>
								</div>
							);
						})}
					</div>
				)}
			</DialogContent>
		</Dialog>
	);
}
