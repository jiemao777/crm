"use client";

import { Button } from "@crm/ui/components/button";
import { Card, CardHeader, CardTitle } from "@crm/ui/components/card";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import {
	formText,
	ShippingAccessNotice,
	ShippingError,
	ShippingField,
	ShippingSelect,
	useShippingAccess,
	useShippingCopy,
} from "../shipments/shipping-ui";

type Logistics = RouterOutputs["shipments"]["logisticsDetail"];
type SaveInput = RouterInputs["shipments"]["logisticsSave"];
type Activity = "active" | "inactive";

const profiles = [
	{ name: "shortName", maxLength: 120 },
	{ name: "englishName", maxLength: 250 },
	{ name: "kind", maxLength: 80 },
	{ name: "contactPerson", maxLength: 150 },
	{ name: "phone", maxLength: 100, type: "tel" },
	{ name: "email", maxLength: 250, type: "email" },
	{ name: "fax", maxLength: 100 },
	{ name: "website", maxLength: 500 },
	{ name: "countryCode", maxLength: 16 },
	{ name: "province", maxLength: 120 },
	{ name: "city", maxLength: 120 },
	{ name: "postcode", maxLength: 50 },
	{ name: "taxNumber", maxLength: 100 },
	{ name: "settlementCurrency", maxLength: 3 },
] as const;

export function LogisticsEditor({
	company: source,
	onCancel,
	onSaved,
}: {
	company?: Logistics;
	onCancel: () => void;
	onSaved: (id: string | null) => void;
}) {
	const copy = useShippingCopy();
	const trpc = useTRPC();
	const client = useQueryClient();
	const id = useId();
	const [company] = useState(source);
	const [activity, setActivity] = useState<Activity>(
		company?.active === false ? "inactive" : "active",
	);
	const save = useMutation(trpc.shipments.logisticsSave.mutationOptions());

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (save.isPending) return;
		const form = new FormData(event.currentTarget);
		const input: SaveInput = {
			id: company?.id,
			version: company?.version,
			code: formText(form, "code") ?? "",
			name: formText(form, "name") ?? "",
			shortName: formText(form, "shortName"),
			englishName: formText(form, "englishName"),
			kind: formText(form, "kind"),
			contactPerson: formText(form, "contactPerson"),
			phone: formText(form, "phone"),
			email: formText(form, "email"),
			fax: formText(form, "fax"),
			website: formText(form, "website"),
			countryCode: formText(form, "countryCode")?.toUpperCase() ?? null,
			province: formText(form, "province"),
			city: formText(form, "city"),
			postcode: formText(form, "postcode"),
			taxNumber: formText(form, "taxNumber"),
			settlementCurrency:
				formText(form, "settlementCurrency")?.toUpperCase() ?? null,
			address: formText(form, "address"),
			advantages: formText(form, "advantages"),
			notes: formText(form, "notes"),
			active: activity === "active",
		};
		try {
			const saved = await save.mutateAsync(input);
			await Promise.all([
				client.invalidateQueries(
					trpc.shipments.logisticsDetail.queryFilter({ id: saved.id }),
				),
				client.invalidateQueries(trpc.shipments.logisticsList.queryFilter()),
				client.invalidateQueries(trpc.shipments.options.queryFilter()),
			]);
			if ("reviewPending" in saved) {
				await client.invalidateQueries(trpc.partnerReviews.list.queryFilter());
				toast.success("已提交档案审核");
				onSaved(null);
			} else onSaved(saved.id);
		} catch {
			return;
		}
	}

	return (
		<Card variant="workspace">
			<form className="flex flex-col gap-4" onSubmit={submit}>
				<CardHeader>
					<CardTitle>
						<h2>{copy(company ? "editLogistics" : "createLogistics")}</h2>
					</CardTitle>
				</CardHeader>
				<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
					<ShippingField
						name="code"
						label={copy("code")}
						defaultValue={company?.code ?? ""}
						maxLength={120}
						required
					/>
					<ShippingField
						name="name"
						label={copy("name")}
						defaultValue={company?.name ?? ""}
						maxLength={250}
						required
					/>
					<Field>
						<FieldLabel htmlFor={id}>{copy("status")}</FieldLabel>
						<ShippingSelect
							id={id}
							label={copy("status")}
							value={activity}
							choices={[
								{ value: "active", label: copy("active") },
								{ value: "inactive", label: copy("inactive") },
							]}
							onChange={setActivity}
						/>
					</Field>
					{profiles.map((field) => (
						<ShippingField
							key={field.name}
							name={field.name}
							label={copy(field.name)}
							defaultValue={company?.[field.name] ?? ""}
							maxLength={field.maxLength}
							type={"type" in field ? field.type : "text"}
						/>
					))}
				</div>
				<ShippingField
					name="address"
					label={copy("address")}
					defaultValue={company?.address ?? ""}
					maxLength={1000}
					multiline
				/>
				<ShippingField
					name="advantages"
					label={copy("advantages")}
					defaultValue={company?.advantages ?? ""}
					maxLength={2000}
					multiline
				/>
				<ShippingField
					name="notes"
					label={copy("notes")}
					defaultValue={company?.notes ?? ""}
					maxLength={4000}
					multiline
				/>
				{save.error ? <ShippingError message={save.error.message} /> : null}
				<div className="flex justify-end gap-2">
					<Button
						variant="outline"
						type="button"
						disabled={save.isPending}
						onClick={onCancel}
					>
						{copy("cancelForm")}
					</Button>
					<Button type="submit" disabled={save.isPending}>
						{copy(save.isPending ? "saving" : "save")}
					</Button>
				</div>
			</form>
		</Card>
	);
}

export function CreateLogistics() {
	const access = useShippingAccess("logistics");
	const router = useRouter();
	const url = useWorkspaceUrl();
	if (!access.read || !access.create)
		return <ShippingAccessNotice access={access} />;
	return (
		<LogisticsEditor
			onCancel={() => router.push(url("/logistics"))}
			onSaved={(id) =>
				router.replace(
					url(id ? `/logistics/${encodeURIComponent(id)}` : "/logistics"),
				)
			}
		/>
	);
}
