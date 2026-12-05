"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Field, FieldLabel } from "@crm/ui/components/field";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";

export function MailSharing({ userId }: { userId: string }) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const cache = useCrmCache();
	const selectId = useId();
	const [recipientId, setRecipientId] = useState("");
	const shares = useQuery(trpc.mailSharing.list.queryOptions());
	const users = useQuery(trpc.users.list.queryOptions());
	const grant = useMutation(
		trpc.mailSharing.grant.mutationOptions({
			onSuccess: async () => {
				setRecipientId("");
				await cache.mailSharing();
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const revoke = useMutation(
		trpc.mailSharing.revoke.mutationOptions({
			onSuccess: () => cache.mailSharing(),
			onError: (error) => toast.error(error.message),
		}),
	);
	const given = new Set(shares.data?.given.map((entry) => entry.recipient.id));
	const choices =
		users.data?.filter((user) => user.id !== userId && !given.has(user.id)) ??
		[];
	const pending = grant.isPending || revoke.isPending;
	return (
		<Card>
			<CardHeader>
				<CardTitle>{t("mailSharing.title")}</CardTitle>
				<CardDescription className="block">
					{t("mailSharing.description")}
				</CardDescription>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				{shares.isError || users.isError ? (
					<Alert variant="destructive">
						<AlertDescription>{t("mailSharing.loadError")}</AlertDescription>
					</Alert>
				) : shares.isPending || users.isPending ? (
					<p>{t("mailSharing.loading")}</p>
				) : (
					<>
						<Field>
							<FieldLabel htmlFor={selectId}>
								{t("mailSharing.recipient")}
							</FieldLabel>
							<Select
								value={recipientId}
								onValueChange={setRecipientId}
								disabled={pending}
							>
								<SelectTrigger id={selectId}>
									<SelectValue placeholder={t("mailSharing.choose")} />
								</SelectTrigger>
								<SelectContent>
									<SelectGroup>
										{choices.map((user) => (
											<SelectItem key={user.id} value={user.id}>
												{user.name} ({user.email})
											</SelectItem>
										))}
									</SelectGroup>
								</SelectContent>
							</Select>
						</Field>
						<AlertDialog>
							<AlertDialogTrigger asChild>
								<Button disabled={!recipientId || pending}>
									{t("mailSharing.grant")}
								</Button>
							</AlertDialogTrigger>
							<AlertDialogContent>
								<AlertDialogHeader>
									<AlertDialogTitle>
										{t("mailSharing.confirmTitle")}
									</AlertDialogTitle>
									<AlertDialogDescription>
										{t("mailSharing.confirmDescription")}
									</AlertDialogDescription>
								</AlertDialogHeader>
								<AlertDialogFooter>
									<AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
									<AlertDialogAction
										disabled={pending}
										onClick={() => grant.mutate({ recipientId })}
									>
										{t("mailSharing.grant")}
									</AlertDialogAction>
								</AlertDialogFooter>
							</AlertDialogContent>
						</AlertDialog>
						{shares.data.given.length === 0 ? (
							<p>{t("mailSharing.private")}</p>
						) : (
							shares.data.given.map(({ recipient }) => (
								<div
									key={recipient.id}
									className="flex items-center justify-between gap-4"
								>
									<span>
										{recipient.name} ({recipient.email})
									</span>
									<AlertDialog>
										<AlertDialogTrigger asChild>
											<Button variant="outline" disabled={pending}>
												{t("mailSharing.revoke")}
											</Button>
										</AlertDialogTrigger>
										<AlertDialogContent>
											<AlertDialogHeader>
												<AlertDialogTitle>
													{t("mailSharing.revokeConfirmTitle")}
												</AlertDialogTitle>
												<AlertDialogDescription>
													{t("mailSharing.revokeConfirmDescription")}
												</AlertDialogDescription>
											</AlertDialogHeader>
											<AlertDialogFooter>
												<AlertDialogCancel>
													{t("common.cancel")}
												</AlertDialogCancel>
												<AlertDialogAction
													disabled={pending}
													onClick={() =>
														revoke.mutate({ recipientId: recipient.id })
													}
												>
													{t("mailSharing.revoke")}
												</AlertDialogAction>
											</AlertDialogFooter>
										</AlertDialogContent>
									</AlertDialog>
								</div>
							))
						)}
						{shares.data.received.length > 0 && (
							<p>
								{t("mailSharing.received", {
									names: shares.data.received
										.map(({ owner }) => owner.name)
										.join(", "),
								})}
							</p>
						)}
					</>
				)}
			</CardContent>
		</Card>
	);
}
