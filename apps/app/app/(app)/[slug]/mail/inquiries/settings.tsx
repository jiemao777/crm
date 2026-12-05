"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Input } from "@crm/ui/components/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";

type Settings = NonNullable<RouterOutputs["websiteInquiry"]["settings"]>;
const fields = [
	"mailbox",
	"contactSender",
	"contactPrefix",
	"inquirySender",
	"inquiryPrefix",
] as const;
export function InquirySettings({ close }: { close: () => void }) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const settings = useQuery(trpc.websiteInquiry.settings.queryOptions());
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<DialogContent className="max-h-[90dvh] overflow-auto">
				<DialogHeader>
					<DialogTitle>{t("websiteInquiry.settings")}</DialogTitle>
				</DialogHeader>
				{settings.isPending ? (
					<p role="status">{t("websiteInquiry.loading")}</p>
				) : settings.error ? (
					<p role="alert">{settings.error.message}</p>
				) : (
					<SettingsForm initial={settings.data ?? null} close={close} />
				)}
			</DialogContent>
		</Dialog>
	);
}
function SettingsForm({
	initial,
	close,
}: {
	initial: Settings | null;
	close: () => void;
}) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const client = useQueryClient();
	const [values, setValues] = useState(
		initial ?? {
			mailbox: "",
			contactSender: "",
			contactPrefix: "",
			inquirySender: "",
			inquiryPrefix: "",
			overdueHours: 24,
		},
	);
	const save = useMutation(
		trpc.websiteInquiry.saveSettings.mutationOptions({
			onSuccess: async () => {
				close();
				await client.invalidateQueries(trpc.websiteInquiry.pathFilter());
			},
			onError: (e) => toast.error(e.message),
		}),
	);
	return (
		<form
			className="grid gap-3"
			onSubmit={(e) => {
				e.preventDefault();
				save.mutate(values);
			}}
		>
			{fields.map((field) => (
				<label key={field} className="grid gap-1 text-sm">
					{t(`websiteInquiry.${field}`)}
					<Input
						required
						type={field.endsWith("Prefix") ? "text" : "email"}
						value={values[field]}
						onChange={(e) => setValues({ ...values, [field]: e.target.value })}
					/>
				</label>
			))}
			<label className="grid gap-1 text-sm">
				{t("websiteInquiry.overdueHours")}
				<Input
					type="number"
					required
					min={1}
					max={720}
					value={values.overdueHours || ""}
					onChange={(e) =>
						setValues({ ...values, overdueHours: Number(e.target.value) })
					}
				/>
			</label>
			<DialogFooter>
				<Button type="button" variant="outline" onClick={close}>
					{t("websiteInquiry.cancel")}
				</Button>
				<Button type="submit" disabled={save.isPending}>
					{t("websiteInquiry.save")}
				</Button>
			</DialogFooter>
		</form>
	);
}
