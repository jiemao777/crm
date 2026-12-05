"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	CustomerBatchDialogBody,
	CustomerBatchDialogContent,
} from "@crm/ui/components/customer-batch-dialog";
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { StarRating } from "@crm/ui/components/star-rating";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useId, useRef, useState } from "react";
import {
	customerAnnualPurchaseOptions,
	isCustomerAnnualPurchaseBand,
} from "@/lib/customer-annual-purchase";
import {
	customerPurchaseIntentOptions,
	isCustomerPurchaseIntent,
} from "@/lib/customer-purchase-intent";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { CustomerBusinessTypePicker } from "./customer-business-type-picker";
import { useCustomerDuplicateConfirmation } from "./customer-duplicate-confirmation";
import { CustomerStagePicker } from "./customer-stage-picker";

export function CustomerBulkFields({
	companyIds,
	disabled,
	onPendingChange,
	onComplete,
}: {
	companyIds: string[];
	disabled: boolean;
	onPendingChange: (pending: boolean) => void;
	onComplete: () => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [open, setOpen] = useState(false);
	const [targets, setTargets] = useState<string[]>([]);
	const [field, setField] = useState<
		| "purchaseIntent"
		| "annualPurchaseBand"
		| "customerStarRating"
		| "businessTypeId"
		| "customerStageId"
		| "poolGroupId"
		| null
	>(null);
	const [value, setValue] = useState<string | null>(null);
	const [customerStage, setCustomerStage] = useState<{
		id: string;
		name: string;
		color: string;
	} | null>(null);
	const [businessType, setBusinessType] = useState<{
		id: string;
		name: string;
	} | null>(null);
	const [working, setWorking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const lock = useRef(false);
	const save = useMutation(trpc.companies.applyBulkField.mutationOptions());
	const allowed =
		access.can("company", "read") && access.can("company", "update");
	const poolGroups = useQuery({
		...trpc.companies.bulkPoolGroupOptions.queryOptions({
			companyIds: targets,
		}),
		enabled: open && allowed && field === "poolGroupId" && targets.length > 0,
	});
	type PoolRequest = Extract<
		RouterInputs["companies"]["applyBulkField"],
		{ field: "poolGroupId" }
	>;
	const duplicate = useCustomerDuplicateConfirmation<{
		request: PoolRequest;
		targetId: string;
	}>((input, confirmation) => {
		void submitPoolGroup({
			...input.request,
			confirmations: [
				...(input.request.confirmations ?? []).filter(
					(item) => item.companyId !== input.targetId,
				),
				{ companyId: input.targetId, confirmation },
			],
		});
	});
	async function submitPoolGroup(request: PoolRequest) {
		if (lock.current || !allowed) return;
		lock.current = true;
		setWorking(true);
		onPendingChange(true);
		setError(null);
		try {
			await save.mutateAsync(request);
			await client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
			setOpen(false);
			onComplete();
		} catch (failure) {
			const targetId =
				failure instanceof TRPCClientError
					? failure.data?.duplicateTargetId
					: undefined;
			if (
				typeof targetId !== "string" ||
				!request.companyIds.includes(targetId) ||
				!duplicate.handle(failure, { request, targetId })
			)
				setError(failure instanceof Error ? failure.message : String(failure));
			if (
				failure instanceof TRPCClientError &&
				["UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND"].includes(
					failure.data?.code ?? "",
				)
			)
				await Promise.allSettled([
					access.retry(),
					client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
				]);
		} finally {
			lock.current = false;
			setWorking(false);
			onPendingChange(false);
		}
	}
	const submit = async () => {
		if (lock.current || !allowed || !field || !value || !targets.length) return;
		if (field === "poolGroupId") {
			if (
				poolGroups.isError ||
				poolGroups.isFetching ||
				!poolGroups.data?.enabled ||
				!poolGroups.data.groups.some((group) => group.id === value)
			)
				return;
			return submitPoolGroup({ companyIds: targets, field, value });
		}
		if (
			field === "purchaseIntent"
				? !isCustomerPurchaseIntent(value)
				: field === "annualPurchaseBand"
					? !isCustomerAnnualPurchaseBand(value)
					: field === "customerStarRating"
						? !/^[1-5]$/.test(value)
						: field === "businessTypeId"
							? businessType?.id !== value
							: customerStage?.id !== value
		)
			return;
		lock.current = true;
		setWorking(true);
		onPendingChange(true);
		setError(null);
		try {
			if (field === "purchaseIntent" && isCustomerPurchaseIntent(value))
				await save.mutateAsync({ companyIds: targets, field, value });
			else if (
				field === "annualPurchaseBand" &&
				isCustomerAnnualPurchaseBand(value)
			)
				await save.mutateAsync({ companyIds: targets, field, value });
			else if (field === "customerStarRating" && /^[1-5]$/.test(value))
				await save.mutateAsync({
					companyIds: targets,
					field,
					value: Number(value),
				});
			else if (field === "businessTypeId" && businessType?.id === value)
				await save.mutateAsync({ companyIds: targets, field, value });
			else if (field === "customerStageId" && customerStage?.id === value)
				await save.mutateAsync({ companyIds: targets, field, value });
			await client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
			setOpen(false);
			onComplete();
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
			if (
				failure instanceof TRPCClientError &&
				["UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND"].includes(
					failure.data?.code ?? "",
				)
			) {
				await Promise.allSettled([
					access.retry(),
					client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
				]);
			}
		} finally {
			lock.current = false;
			setWorking(false);
			onPendingChange(false);
		}
	};
	return (
		<>
			{duplicate.dialog}
			<Button
				variant="outline"
				disabled={disabled || working || !allowed || !companyIds.length}
				onClick={() => {
					setTargets([...companyIds]);
					duplicate.clear();
					setField(null);
					setBusinessType(null);
					setCustomerStage(null);
					setValue(null);
					setError(null);
					setOpen(true);
				}}
			>
				{zh ? localizeUiText(language, "编辑字段") : "Edit fields"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(next) => {
					if (!working) setOpen(next);
				}}
			>
				<CustomerBatchDialogContent kind="fields">
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, {
										parts: ["将 ", " 个客户编辑字段"],
										values: [targets.length],
									})
								: `Edit fields for ${targets.length} customers`}
						</DialogTitle>
						<DialogDescription className="sr-only">
							{zh
								? localizeUiText(
										language,
										"将所选字段设为统一值，保留其他客户信息。",
									)
								: "Set the selected field to one value while keeping other customer information."}
						</DialogDescription>
					</DialogHeader>
					<CustomerBatchDialogBody>
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor={`${id}-field`}>
									{zh ? localizeUiText(language, "编辑字段") : "Field"}
								</FieldLabel>
								<Select
									value={field ?? ""}
									disabled={working || !allowed}
									onValueChange={(next) => {
										if (
											next === "purchaseIntent" ||
											next === "annualPurchaseBand" ||
											next === "customerStarRating" ||
											next === "businessTypeId" ||
											next === "customerStageId" ||
											next === "poolGroupId"
										) {
											setField(next);
											setBusinessType(null);
											setCustomerStage(null);
											setValue(null);
										}
									}}
								>
									<SelectTrigger id={`${id}-field`}>
										<SelectValue
											placeholder={
												zh
													? localizeUiText(language, "选择字段")
													: "Select a field"
											}
										/>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="poolGroupId">
											{zh ? localizeUiText(language, "公海组") : "Pool group"}
										</SelectItem>
										<SelectItem value="customerStageId">
											{zh
												? localizeUiText(language, "客户阶段")
												: "Customer stage"}
										</SelectItem>
										<SelectItem value="businessTypeId">
											{zh
												? localizeUiText(language, "客户类型")
												: "Business type"}
										</SelectItem>
										<SelectItem value="customerStarRating">
											{zh
												? localizeUiText(language, "客户星级")
												: "Customer rating"}
										</SelectItem>
										<SelectItem value="purchaseIntent">
											{zh
												? localizeUiText(language, "采购意向")
												: "Purchase intent"}
										</SelectItem>
										<SelectItem value="annualPurchaseBand">
											{zh
												? localizeUiText(language, "年采购额")
												: "Annual purchases"}
										</SelectItem>
									</SelectContent>
								</Select>
							</Field>
							{field === "poolGroupId" && (
								<Field>
									<FieldLabel htmlFor={`${id}-pool-group`}>
										{zh ? localizeUiText(language, "公海组") : "Pool group"}
									</FieldLabel>
									<Select
										value={value ?? ""}
										disabled={
											working ||
											!allowed ||
											poolGroups.isFetching ||
											!poolGroups.data?.enabled ||
											!poolGroups.data.groups.length
										}
										onValueChange={setValue}
									>
										<SelectTrigger id={`${id}-pool-group`}>
											<SelectValue
												placeholder={
													zh
														? localizeUiText(
																language,
																"选择所有客户共同所属的组",
															)
														: "Select a common pool group"
												}
											/>
										</SelectTrigger>
										<SelectContent>
											{poolGroups.data?.groups.map((group) => (
												<SelectItem key={group.id} value={group.id}>
													{group.name}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
									{!poolGroups.isFetching &&
										(!poolGroups.data?.enabled ||
											!poolGroups.data.groups.length ||
											poolGroups.isError) && (
											<Alert>
												<AlertDescription>
													{poolGroups.isError
														? zh
															? localizeUiText(
																	language,
																	"无法读取公海组，请重新打开后重试。",
																)
															: "Unable to load pool groups."
														: zh
															? localizeUiText(
																	language,
																	"没有全部客户负责人和跟进人共同所属的有效公海组。",
																)
															: "No valid group includes all selected customer owners and followers."}
												</AlertDescription>
											</Alert>
										)}
								</Field>
							)}
							{field === "customerStarRating" && (
								<Field>
									<FieldLabel htmlFor={`${id}-rating`}>
										{zh
											? localizeUiText(language, "客户星级")
											: "Customer rating"}
									</FieldLabel>
									<StarRating
										id={`${id}-rating`}
										label={
											zh
												? localizeUiText(language, "客户星级")
												: "Customer rating"
										}
										value={value === null ? null : Number(value)}
										disabled={working || !allowed}
										onValueChange={(next) => setValue(String(next))}
									/>
								</Field>
							)}
							{field === "customerStageId" && (
								<Field>
									<FieldLabel htmlFor={`${id}-stage`}>
										{zh
											? localizeUiText(language, "客户阶段")
											: "Customer stage"}
									</FieldLabel>
									<CustomerStagePicker
										id={`${id}-stage`}
										value={customerStage}
										disabled={working || !allowed}
										onChange={(next) => {
											setCustomerStage(next);
											setValue(next?.id ?? null);
										}}
									/>
								</Field>
							)}
							{field === "businessTypeId" && (
								<Field>
									<FieldLabel htmlFor={`${id}-business-type`}>
										{zh
											? localizeUiText(language, "客户类型")
											: "Business type"}
									</FieldLabel>
									<CustomerBusinessTypePicker
										id={`${id}-business-type`}
										value={businessType}
										disabled={working || !allowed}
										onChange={(next) => {
											setBusinessType(next);
											setValue(next?.id ?? null);
										}}
									/>
								</Field>
							)}
							{(field === "purchaseIntent" ||
								field === "annualPurchaseBand") && (
								<Field>
									<FieldLabel htmlFor={`${id}-value`}>
										{field === "purchaseIntent"
											? zh
												? localizeUiText(language, "采购意向")
												: "Purchase intent"
											: zh
												? localizeUiText(language, "年采购额")
												: "Annual purchases"}
									</FieldLabel>
									<Select
										value={value ?? ""}
										disabled={working || !allowed}
										onValueChange={(next) => {
											if (
												field === "purchaseIntent"
													? isCustomerPurchaseIntent(next)
													: isCustomerAnnualPurchaseBand(next)
											)
												setValue(next);
										}}
									>
										<SelectTrigger id={`${id}-value`}>
											<SelectValue
												placeholder={
													zh
														? localizeUiText(language, "请选择")
														: "Select a value"
												}
											/>
										</SelectTrigger>
										<SelectContent>
											{(field === "purchaseIntent"
												? customerPurchaseIntentOptions(language)
												: customerAnnualPurchaseOptions(language)
											).map((option) => (
												<SelectItem key={option.value} value={option.value}>
													{option.label}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</Field>
							)}
						</FieldGroup>
						{error && (
							<Alert>
								<AlertDescription>{error}</AlertDescription>
							</Alert>
						)}
						{!allowed ? (
							<Alert>
								<AlertDescription>{access.reason}</AlertDescription>
							</Alert>
						) : null}
					</CustomerBatchDialogBody>
					<DialogFooter>
						<Button
							variant="outline"
							disabled={working}
							onClick={() => setOpen(false)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							disabled={
								working ||
								!allowed ||
								!field ||
								!value ||
								(field === "poolGroupId" &&
									(poolGroups.isError ||
										poolGroups.isFetching ||
										!poolGroups.data?.enabled ||
										!poolGroups.data.groups.some(
											(group) => group.id === value,
										)))
							}
							onClick={() => void submit()}
						>
							{working
								? zh
									? localizeUiText(language, "正在保存…")
									: "Saving…"
								: zh
									? localizeUiText(language, "确定")
									: "Confirm"}
						</Button>
					</DialogFooter>
				</CustomerBatchDialogContent>
			</Dialog>
		</>
	);
}
