"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { purchaseActions } from "./purchase-copy";
import {
	PurchaseError,
	PurchaseInput,
	PurchaseLookup,
	type PurchaseOption,
	usePurchaseCopy,
} from "./purchase-ui";

type PurchaseOrder = RouterOutputs["purchaseOrders"]["detail"];
export type PurchaseAction = keyof typeof purchaseActions;

export function PurchaseWorkflowDialog({
	order,
	action,
	close,
}: {
	order: PurchaseOrder;
	action: PurchaseAction;
	close: () => void;
}) {
	const copy = usePurchaseCopy();
	const { t } = useLanguage();
	const trpc = useTRPC();
	const client = useQueryClient();
	const submit = useMutation(trpc.purchaseOrders.submit.mutationOptions());
	const transition = useMutation(
		trpc.purchaseOrders.transition.mutationOptions(),
	);
	const [approver, setApprover] = useState<PurchaseOption | null>(
		order.approver ?? null,
	);
	const [backup, setBackup] = useState<PurchaseOption | null>(
		order.backupApprover ?? null,
	);
	const [message, setMessage] = useState("");
	const pending = submit.isPending || transition.isPending;
	const formId = useId();
	const manualApproval = order.approvalPolicy?.required ?? true;

	async function run(form: FormData) {
		setMessage("");
		const record = { id: order.id, version: order.version };
		const field = (name: string) =>
			String(form.get(name) ?? "").trim() || undefined;
		try {
			if (action === "submit") {
				if (manualApproval && !approver) return;
				await submit.mutateAsync({
					...record,
					workflowVersion: order.approvalPolicy?.version,
					approverId: manualApproval ? approver?.id : undefined,
					backupApproverId: manualApproval ? backup?.id : undefined,
				});
			} else {
				await transition.mutateAsync({
					...record,
					action,
					note: field("note"),
					actualDeliveryDate: field("actualDeliveryDate"),
					etd: field("etd"),
					eta: field("eta"),
					trackingNo: field("trackingNo"),
					carrier: field("carrier"),
				});
			}
			await Promise.all([
				client.invalidateQueries(
					trpc.purchaseOrders.detail.queryFilter({ id: order.id }),
				),
				client.invalidateQueries(trpc.purchaseOrders.list.queryFilter()),
			]);
			toast.success(copy("actionDone"));
			close();
		} catch (error) {
			setMessage(error instanceof Error ? error.message : copy("actionError"));
		}
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !pending) close();
			}}
		>
			<DialogContent scrollable>
				<DialogHeader>
					<DialogTitle>{copy(purchaseActions[action])}</DialogTitle>
					<DialogDescription>
						{order.poNumber}
						{action === "submit"
							? ` · ${copy(manualApproval ? (order.approvalPolicy?.thresholdCny ? "thresholdApproval" : "approvalRule") : "belowThreshold")}`
							: null}
					</DialogDescription>
				</DialogHeader>
				<form
					id={formId}
					onSubmit={(event) => {
						event.preventDefault();
						if (!pending) void run(new FormData(event.currentTarget));
					}}
				>
					<fieldset disabled={pending} className="grid min-w-0 gap-3">
						{action === "submit" && manualApproval ? (
							<>
								<PurchaseLookup
									disabled={pending}
									kind="approvers"
									label={copy("approver")}
									value={approver}
									onChange={setApprover}
									exclude={backup ? [backup.id] : []}
								/>
								<PurchaseLookup
									disabled={pending}
									kind="approvers"
									label={copy("backupApprover")}
									value={backup}
									onChange={setBackup}
									empty="noBackup"
									exclude={approver ? [approver.id] : []}
								/>
							</>
						) : action !== "submit" ? (
							<PurchaseInput
								name="note"
								label={copy(
									action === "reject"
										? "rejectReason"
										: action === "approve"
											? "approvalReason"
											: "notes",
								)}
								multiline
								required={action === "reject"}
								maxLength={2000}
							/>
						) : null}
						{action === "dispatch" ? (
							<>
								<PurchaseInput name="etd" type="date" label={copy("etd")} />
								<PurchaseInput name="eta" type="date" label={copy("eta")} />
								<PurchaseInput
									name="trackingNo"
									label={copy("trackingNo")}
									maxLength={120}
								/>
								<PurchaseInput
									name="carrier"
									label={copy("carrier")}
									maxLength={120}
								/>
							</>
						) : null}
						{action === "deliver" ? (
							<PurchaseInput
								name="actualDeliveryDate"
								type="date"
								label={copy("actualDelivery")}
							/>
						) : null}
					</fieldset>
				</form>
				{message ? <PurchaseError message={message} /> : null}
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={pending}
						onClick={close}
					>
						{t("common.cancel")}
					</Button>
					<Button
						type="submit"
						form={formId}
						disabled={
							pending || (action === "submit" && manualApproval && !approver)
						}
					>
						{t("common.confirm")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
