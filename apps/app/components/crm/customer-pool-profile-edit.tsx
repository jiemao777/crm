"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import {
	CustomerFieldGate,
	useCustomerFields,
} from "@/lib/use-customer-fields";
import { CustomerCountrySelect } from "./customer-country-select";
import { useCustomerDuplicateConfirmation } from "./customer-duplicate-confirmation";

const fields = [
	["name", "客户名称", "Name"],
	["shortName", "简称", "Short name"],
	["website", "网站", "Website"],
	["country", "国家地区", "Country"],
	["city", "城市", "City"],
	["address", "地址", "Address"],
	["industry", "行业", "Industry"],
	["phone", "电话", "Phone"],
	["fax", "传真", "Fax"],
	["email", "邮箱", "Email"],
	["linkedinUrl", "LinkedIn", "LinkedIn"],
	["language", "语言", "Language"],
	["timezone", "时区", "Time zone"],
	["description", "客户描述", "Description"],
] as const;

export function CustomerPoolProfileEdit({
	customer,
}: {
	customer: RouterOutputs["customerPool"]["byId"];
}) {
	const [open, setOpen] = useState(false);
	const { language } = useLanguage();
	if (!customer.canEdit) return null;
	return (
		<>
			<Button variant="outline" onClick={() => setOpen(true)}>
				{language !== "en" ? localizeUiText(language, "编辑") : "Edit"}
			</Button>
			{open ? (
				<ProfileForm customer={customer} close={() => setOpen(false)} />
			) : null}
		</>
	);
}

function ProfileForm({
	customer,
	close,
}: {
	customer: RouterOutputs["customerPool"]["byId"];
	close: () => void;
}) {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const fieldPolicy = useCustomerFields("customer_pool");
	const [values, setValues] = useState(() =>
		Object.fromEntries(fields.map(([key]) => [key, customer[key] ?? ""])),
	);
	const mutation = useMutation(
		trpc.customerPool.updateProfile.mutationOptions({
			onError: (error, input) => {
				duplicate.handle(error, input);
			},
			onSuccess: async () => {
				await cache.invalidateQueries({
					queryKey: trpc.customerPool.pathKey(),
				});
				close();
			},
		}),
	);
	const duplicate = useCustomerDuplicateConfirmation<
		RouterInputs["customerPool"]["updateProfile"]
	>((input, duplicateConfirmation) =>
		mutation.mutate({ ...input, duplicateConfirmation }),
	);
	return (
		<Dialog
			open
			onOpenChange={(next) => {
				if (!next && !mutation.isPending) close();
			}}
		>
			{duplicate.dialog}
			<DialogContent scrollable>
				<DialogHeader>
					<DialogTitle>
						{zh
							? localizeUiText(language, "编辑公海客户")
							: "Edit public-pool customer"}
					</DialogTitle>
				</DialogHeader>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						const data = Object.fromEntries(
							fields.flatMap(([key]) =>
								values[key]?.trim() === (customer[key] ?? "")
									? []
									: [
											[
												key,
												values[key]?.trim() || (key === "timezone" ? null : ""),
											],
										],
							),
						);
						if (!Object.keys(data).length) {
							close();
							return;
						}
						mutation.mutate({
							companyId: customer.id,
							version: customer.poolVersion,
							expectedUpdatedAt: customer.updatedAt,
							data: fieldPolicy.filterPatch(data, "update"),
						});
					}}
				>
					<FieldGroup>
						{fields.map(([key, cn, en]) => (
							<CustomerFieldGate
								key={key}
								field={key}
								object="customer_pool"
								action="update"
							>
								<Field key={key}>
									<FieldLabel htmlFor={`pool-edit-${key}`}>
										{zh ? cn : en}
									</FieldLabel>
									{key === "country" ? (
										<CustomerCountrySelect
											id={`pool-edit-${key}`}
											value={values[key] ?? ""}
											disabled={mutation.isPending}
											onChange={(value) =>
												setValues({ ...values, country: value })
											}
										/>
									) : (
										<Input
											id={`pool-edit-${key}`}
											required={key === "name"}
											value={values[key] ?? ""}
											disabled={mutation.isPending}
											onChange={(event) =>
												setValues({ ...values, [key]: event.target.value })
											}
										/>
									)}
								</Field>
							</CustomerFieldGate>
						))}
					</FieldGroup>
					{mutation.error ? (
						<Alert variant="destructive">
							<AlertDescription>{mutation.error.message}</AlertDescription>
						</Alert>
					) : null}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={mutation.isPending}
							onClick={close}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button type="submit" disabled={mutation.isPending}>
							{zh ? localizeUiText(language, "保存") : "Save"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
