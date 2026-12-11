"use client";

import { customerTimeZone } from "@crm/db/customer-time-zone";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { CustomerBusinessTypePicker } from "@/components/crm/customer-business-type-picker";
import { useCustomerDuplicateConfirmation } from "@/components/crm/customer-duplicate-confirmation";
import { CustomerMainProductsField } from "@/components/crm/customer-main-products-field";
import { CustomerPoolGroupField } from "@/components/crm/customer-pool-group-field";
import { CustomerResourceSharing } from "@/components/crm/customer-resource-sharing";
import { CustomerSourcePicker } from "@/components/crm/customer-source-picker";
import {
	InlineField,
	InlineSelectField,
	savingField,
} from "@/components/crm/inline-field";
import {
	CompanySocials,
	hasCompanyLinks,
} from "@/components/crm/social-links";
import {
	DetailSheetBody,
	DetailSheetProperties,
	DetailSheetProperty,
	DetailSheetProse,
	DetailSheetSection,
} from "@/components/detail-sheet";
import {
	customerAnnualPurchaseOptions,
	isCustomerAnnualPurchaseBand,
} from "@/lib/customer-annual-purchase";
import { computeCustomerProfileCompleteness } from "@/lib/customer-detail-v5-helpers";
import {
	customerPurchaseIntentOptions,
	isCustomerPurchaseIntent,
} from "@/lib/customer-purchase-intent";
import { useLanguage } from "@/lib/i18n";
import { buyerLocalTime, timezoneOptions } from "@/lib/timezones";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useRecordAccess } from "@/lib/use-access";
import { CustomerFieldGate } from "@/lib/use-customer-fields";
import { CompanyAddressField } from "./company-address-field";

type Company = RouterOutputs["companies"]["byId"];

const UNASSIGNED = "unassigned";

export function CompanyV5Overview({
	company,
	onOpenResearch,
}: {
	company: Company;
	onOpenResearch?: () => void;
}) {
	const { language, locale, t } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const permission = useRecordAccess("company", company.id);
	const trpc = useTRPC();
	const cache = useCrmCache();
	const localZone = customerTimeZone(company);
	const completeness = computeCustomerProfileCompleteness(company);
	const duplicate = useCustomerDuplicateConfirmation<
		RouterInputs["companies"]["update"]
	>((input, duplicateConfirmation) =>
		update.mutate({ ...input, data: { ...input.data, duplicateConfirmation } }),
	);
	const update = useMutation(
		trpc.companies.update.mutationOptions({
			onSuccess: () => cache.company(company.id, { settle: "record" }),
			onError: (error, input) => {
				if (!duplicate.handle(error, input)) toast.error(error.message);
			},
		}),
	);
	const save = (data: Record<string, string | null>) =>
		update.mutate({ id: company.id, data });
	const isSaving = savingField(update);
	const completenessLabel = completeness.missingLabels.length
		? text(
				`完整度 ${completeness.percent}% · 缺 ${completeness.missingLabels.length} 项`,
				`${completeness.percent}% complete · ${completeness.missingLabels.length} missing`,
			)
		: text(
				`完整度 ${completeness.percent}%`,
				`${completeness.percent}% complete`,
			);

	return (
		<DetailSheetBody>
			{duplicate.dialog}
			<DetailSheetSection
				title={text("业务画像与采购需求", "Business profile & purchasing needs")}
				action={
					<div className="flex items-center gap-2">
						<Badge variant="secondary" className="font-normal">
							{completenessLabel}
						</Badge>
						{completeness.missingLabels.length > 0 && onOpenResearch ? (
							<Button
								variant="link"
								size="xs"
								onClick={onOpenResearch}
							>
								{text("AI 补全", "AI fill")}
							</Button>
						) : null}
					</div>
				}
			>
				{company.description ? (
					<DetailSheetProse>{company.description}</DetailSheetProse>
				) : (
					<div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed p-3">
						<p className="text-muted-foreground text-sm">
							{text(
								"暂无公司简介。可手动补充，或运行 AI 背调自动生成。",
								"No company summary yet. Add one manually or generate it with AI research.",
							)}
						</p>
						{onOpenResearch ? (
							<Button
								variant="outline"
								size="sm"
								onClick={onOpenResearch}
							>
								{text("AI 补全简介", "AI summary")}
							</Button>
						) : null}
					</div>
				)}
				<DetailSheetProperties columns={2}>
					<CustomerFieldGate
						field="leadSource"
						object="company"
						action="update"
					>
						<DetailSheetProperty label={text("客户来源", "Lead source")}>
							<CustomerSourcePicker
								target={
									company.customerType === "LEAD" ? "LEAD" : "CUSTOMER"
								}
								value={company.leadSource}
								preserveCurrent
								commitOnBlur
								disabled={
									!permission.can("update") || isSaving("leadSource")
								}
								onChange={(leadSource) => save({ leadSource })}
							/>
							{company.additionalLeadSources?.length ? (
								<p className="mt-1 text-muted-foreground text-sm">
									{company.additionalLeadSources.join("、")}
								</p>
							) : null}
						</DetailSheetProperty>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="industry"
						object="company"
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={text("所属行业", "Industry")}
							value={company.industry}
							saving={isSaving("industry")}
							onSave={(industry) => save({ industry })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="purchaseIntent"
						object="company"
						action="update"
					>
						<InlineSelectField
							disabled={
								!permission.can("update") || isSaving("purchaseIntent")
							}
							disabledReason={permission.reason}
							label={text("采购意向", "Purchase intent")}
							value={company.purchaseIntent ?? UNASSIGNED}
							options={[
								{ value: UNASSIGNED, label: text("未设置", "Not set") },
								...customerPurchaseIntentOptions(language),
							]}
							onSave={(value) =>
								value === UNASSIGNED
									? save({ purchaseIntent: null })
									: isCustomerPurchaseIntent(value)
										? save({ purchaseIntent: value })
										: Promise.resolve()
							}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="annualPurchaseBand"
						object="company"
						action="update"
					>
						<InlineSelectField
							disabled={
								!permission.can("update") || isSaving("annualPurchaseBand")
							}
							disabledReason={permission.reason}
							label={text("年采购额", "Annual purchases")}
							value={company.annualPurchaseBand ?? UNASSIGNED}
							options={[
								{ value: UNASSIGNED, label: text("未设置", "Not set") },
								...customerAnnualPurchaseOptions(language),
							]}
							onSave={(value) =>
								value === UNASSIGNED
									? save({ annualPurchaseBand: null })
									: isCustomerAnnualPurchaseBand(value)
										? save({ annualPurchaseBand: value })
										: Promise.resolve()
							}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="mainProductCategoryIds"
						object="company"
						action="update"
					>
						<DetailSheetProperty label={text("主营产品", "Main products")}>
							<CustomerMainProductsField
								companyId={company.id}
								values={company.mainProductCategoryIds}
								selections={company.mainProducts}
							/>
						</DetailSheetProperty>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="productInterest"
						object="company"
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={text("意向产品", "Product interest")}
							value={company.productInterest}
							saving={isSaving("productInterest")}
							onSave={(productInterest) => save({ productInterest })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="targetMarkets"
						object="company"
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={t("company.targetMarkets")}
							value={company.targetMarkets}
							saving={isSaving("targetMarkets")}
							onSave={(targetMarkets) => save({ targetMarkets })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="businessType"
						object="company"
						action="update"
					>
						<DetailSheetProperty label={text("客户类型", "Business type")}>
							<CustomerBusinessTypePicker
								value={company.businessType}
								disabled={!permission.can("update") || update.isPending}
								onChange={(value) =>
									save({ businessTypeId: value?.id ?? null })
								}
							/>
						</DetailSheetProperty>
					</CustomerFieldGate>
				</DetailSheetProperties>
			</DetailSheetSection>
			<DetailSheetSection
				title={text("企业基础资料", "Company basics")}
				action={
					<span className="text-muted-foreground text-xs">
						{text("悬停任意字段可直接编辑", "Hover a field to edit")}
					</span>
				}
			>
				<DetailSheetProperties columns={2}>
					<CustomerFieldGate
						field="shortName"
						object="company"
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={text("公司简称", "Short name")}
							value={company.shortName}
							saving={isSaving("shortName")}
							onSave={(shortName) => save({ shortName })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="customerNumber"
						object="company"
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={text("客户编号", "Customer number")}
							value={company.customerNumber}
							saving={isSaving("customerNumber")}
							onSave={(customerNumber) => save({ customerNumber })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate field="name" object="company" action="update">
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={text("公司名称", "Company name")}
							value={company.name}
							saving={isSaving("name")}
							onSave={(name) => name && save({ name })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate field="domain" object="company" action="update">
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={t("company.domain")}
							value={company.domain}
							type="url"
							saving={isSaving("domain")}
							onSave={(domain) => save({ domain })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="website"
						object="company"
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={text("官网", "Website")}
							value={company.website}
							type="url"
							saving={isSaving("website")}
							onSave={(website) => save({ website })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate field="phone" object="company" action="update">
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={t("common.phone")}
							value={company.phone}
							type="tel"
							saving={isSaving("phone")}
							onSave={(phone) => save({ phone })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate field="fax" object="company" action="update">
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={text("传真", "Fax")}
							value={company.fax}
							type="tel"
							saving={isSaving("fax")}
							onSave={(fax) => save({ fax })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate field="email" object="company" action="update">
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={text("公司邮箱", "Company email")}
							value={company.email}
							type="email"
							saving={isSaving("email")}
							onSave={(email) => save({ email })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="country"
						object="company"
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={t("company.country")}
							value={company.country}
							saving={isSaving("country")}
							onSave={(country) => save({ country })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate field="city" object="company" action="update">
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={t("company.city")}
							value={company.city}
							saving={isSaving("city")}
							onSave={(city) => save({ city })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="timezone"
						object="company"
						action="update"
					>
						<InlineSelectField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={text("时区", "Timezone")}
							value={company.timezone ?? UNASSIGNED}
							options={[
								{ value: UNASSIGNED, label: t("common.unassigned") },
								...timezoneOptions(),
							]}
							onSave={(timezone) =>
								save({
									timezone: timezone === UNASSIGNED ? null : timezone,
								})
							}
						/>
					</CustomerFieldGate>
					<DetailSheetProperty label={text("当地时间", "Local time")}>
						{localZone ? (
							<span className="tabular-nums">
								{buyerLocalTime(localZone.timeZone, locale)}
								{localZone.inferred ? t("company.localTimeInferred") : ""}
							</span>
						) : (
							<span className="text-muted-foreground">
								{text("未填写", "Not set")}
							</span>
						)}
					</DetailSheetProperty>
				</DetailSheetProperties>
				<CompanyAddressField
					key={`${company.id}:${company.address ?? ""}`}
					companyId={company.id}
					address={company.address}
				/>
			</DetailSheetSection>
			<DetailSheetSection
				collapsible
				defaultOpen={false}
				title={text("系统与公海信息", "System & pool information")}
			>
				<DetailSheetProperties columns={2}>
					<CustomerPoolGroupField
						companyId={company.id}
						group={company.poolGroup}
					/>
					<DetailSheetProperty label={text("资源共享", "Resource sharing")}>
						<CustomerResourceSharing
							key={company.id}
							companyId={company.id}
						/>
					</DetailSheetProperty>
					<DetailSheetProperty label={text("创建时间", "Created")}>
						{new Intl.DateTimeFormat(locale, {
							dateStyle: "medium",
							timeStyle: "short",
						}).format(new Date(company.createdAt))}
					</DetailSheetProperty>
					<DetailSheetProperty label={text("创建来源", "Source")}>
						{company.source || "—"}
					</DetailSheetProperty>
					<DetailSheetProperty
						label={text("社媒链接", "Social links")}
						wide
					>
						{hasCompanyLinks(company) ? (
							<CompanySocials company={company} />
						) : (
							<span className="text-muted-foreground">
								{text("未填写", "Not set")}
							</span>
						)}
					</DetailSheetProperty>
				</DetailSheetProperties>
			</DetailSheetSection>
		</DetailSheetBody>
	);
}
