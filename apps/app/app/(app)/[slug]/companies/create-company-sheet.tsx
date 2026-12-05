"use client";

import Add from "@carbon/icons-react/es/Add";
import { grantScopes } from "@crm/db/access-policy";
import type { CustomerAnnualPurchaseBand } from "@crm/db/customer-fields";
import { resolveCustomerImportCountry } from "@crm/db/customer-import-countries";
import { Button } from "@crm/ui/components/button";
import { CustomerTag, CustomerTagList } from "@crm/ui/components/customer-tag";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import { FilterMultiSelect } from "@crm/ui/components/filter-multi-select";
import { Icon } from "@crm/ui/components/icon";
import { Input } from "@crm/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@crm/ui/components/radio-group";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import {
	Sheet,
	SheetClose,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
} from "@crm/ui/components/sheet";
import { Spinner } from "@crm/ui/components/spinner";
import { StarRating } from "@crm/ui/components/star-rating";
import { Switch } from "@crm/ui/components/switch";
import { Textarea } from "@crm/ui/components/textarea";
import { toDay } from "@crm/ui/lib/format";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Sparkles } from "lucide-react";
import { parseAsBoolean, useQueryStates } from "nuqs";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
	BuiltinFieldNotice,
	RequiredBuiltinInputs,
} from "@/components/crm/customer-builtin-field-inputs";
import { CustomerBusinessTypePicker } from "@/components/crm/customer-business-type-picker";
import { CustomerContactImageInput } from "@/components/crm/customer-contact-image-input";
import { CustomerCountrySelect } from "@/components/crm/customer-country-select";
import { useCustomerDuplicateConfirmation } from "@/components/crm/customer-duplicate-confirmation";
import { CustomerMainProductPicker } from "@/components/crm/customer-main-product-picker";
import { CustomerSourceMultiSelect } from "@/components/crm/customer-source-multi-select";
import { CustomerStagePicker } from "@/components/crm/customer-stage-picker";
import { CustomerTagForm } from "@/components/crm/customer-tag-form";
import { useOpenRecord } from "@/components/crm/record-sheet/record-stack";
import {
	customerAnnualPurchaseOptions,
	isCustomerAnnualPurchaseBand,
} from "@/lib/customer-annual-purchase";
import { suggestCustomerCountry } from "@/lib/customer-country-suggestion";
import {
	type CustomerPurchaseIntent,
	customerPurchaseIntentOptions,
	isCustomerPurchaseIntent,
} from "@/lib/customer-purchase-intent";
import { useLanguage } from "@/lib/i18n";
import {
	explicitLeadSource,
	matchLeadSourceOption,
	type ParsedLead,
	parseLeadText,
	resolveLeadCompanyName,
	resolveLeadContact,
	splitLeadPhone,
} from "@/lib/parse-lead";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import {
	CustomerFieldGate,
	useCustomerFields,
} from "@/lib/use-customer-fields";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

const UNASSIGNED = "unassigned";
const NO_CODE = "none";
const creationParams = {
	new: parseAsBoolean.withDefault(false),
	createAi: parseAsBoolean.withDefault(false),
};

const PHONE_CODES = [
	"+1",
	"+7",
	"+20",
	"+27",
	"+30",
	"+31",
	"+32",
	"+33",
	"+34",
	"+39",
	"+41",
	"+43",
	"+44",
	"+45",
	"+46",
	"+47",
	"+48",
	"+49",
	"+52",
	"+55",
	"+60",
	"+61",
	"+62",
	"+64",
	"+65",
	"+66",
	"+81",
	"+82",
	"+84",
	"+86",
	"+90",
	"+91",
	"+92",
	"+94",
	"+254",
	"+351",
	"+353",
	"+358",
	"+880",
	"+966",
	"+971",
	"+972",
] as const;

const SOCIAL_PLATFORMS = [
	{ value: "linkedin", label: "LinkedIn" },
	{ value: "facebook", label: "Facebook" },
	{ value: "twitter", label: "X / Twitter" },
] as const;

type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number]["value"];

const CONTACT_SENIORITY_OPTIONS = [
	["普通职员", "Staff"],
	["中层管理者", "Middle management"],
	["高层管理者", "Senior management"],
] as const;

type ContactPrefillField =
	| "name"
	| "nickname"
	| "email"
	| "phoneCode"
	| "phone";

type ContactDraft = {
	key: number;
	name: string;
	nickname: string;
	email: string;
	phoneCode: string;
	phone: string;
	preservedFields: Partial<Record<ContactPrefillField, boolean>>;
	socialPlatform: SocialPlatform;
	socialUrl: string;
	detailsExpanded?: boolean;
	preparingImage?: boolean;
	extra: Partial<
		Record<
			| "lastName"
			| "title"
			| "seniority"
			| "birthday"
			| "gender"
			| "notes"
			| "imageUrl"
			| "linkedinUrl"
			| "facebookUrl"
			| "twitterUrl",
			string
		>
	>;
};

function newContactDraft(key: number): ContactDraft {
	return {
		key,
		name: "",
		nickname: "",
		email: "",
		phoneCode: NO_CODE,
		phone: "",
		preservedFields: {},
		socialPlatform: "linkedin",
		socialUrl: "",
		extra: {},
	};
}

function contactPhone(contact: ContactDraft) {
	const value = contact.phone.trim();
	if (!value || /^(\+|00)/.test(value) || contact.phoneCode === NO_CODE)
		return value;
	return `${contact.phoneCode} ${value}`;
}

function priorityField(name: string) {
	const label = name.replace(/^小满[·・]\s*/, "").trim();
	if (["录入日期", "录入时间"].includes(label)) return 0;
	return label === "产品范围" ? 1 : 2;
}

function domainFromWebsite(value: string): string | null {
	const trimmed = value.trim().toLowerCase();
	if (!trimmed) return null;
	try {
		const url = new URL(
			/^[a-z][a-z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`,
		);
		const host = url.hostname.replace(/^www\./, "");
		return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : null;
	} catch {
		return null;
	}
}

function nameFromDomain(domain: string): string {
	return (domain.split(".")[0] ?? "")
		.split(/[-_]+/)
		.filter(Boolean)
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

export function CreateCompanySheet({
	showTrigger = true,
	initialAi = false,
	assistantContext,
	mailContext,
}: {
	showTrigger?: boolean;
	initialAi?: boolean;
	assistantContext?: {
		text: string;
		onClose: () => void;
		onCreated: () => void;
	};
	mailContext?: {
		companyName?: string | null;
		threadId: string;
		source?: { messageId: string; email: string };
		name: string;
		email: string;
		text?: string;
		onClose: () => void;
		onCloseAutoFocus?: (event: Event) => void;
		onCreated: () => Promise<unknown>;
	};
}) {
	const access = useAccess();
	const fieldPolicy = useCustomerFields("company");
	const { t, language } = useLanguage();
	const openRecord = useOpenRecord();
	const trpc = useTRPC();
	const ai = useQuery(trpc.settings.aiStatus.queryOptions());
	const aiDisabled = ai.data?.enabled === false;
	const cache = useCrmCache();
	const client = useQueryClient();
	const workspaceUrl = useWorkspaceUrl();
	const permission = access.permission;
	const canManageCustomerSettings =
		permission &&
		(permission.enabled
			? grantScopes(permission.grants, "settings", "manage_customer").includes(
					"all",
				)
			: ["owner", "admin"].includes(permission.systemRole));
	const canCreateTag =
		fieldPolicy.can("customerTags", "create") &&
		(canManageCustomerSettings || access.can("company", "update"));

	const [{ new: queryOpen, createAi }, setQueryOpen] =
		useQueryStates(creationParams);
	const externalContext = mailContext ?? assistantContext;
	const aiMode =
		initialAi || Boolean(assistantContext) || (!externalContext && createAi);
	const open = Boolean(externalContext) || queryOpen;
	const [aiPanel, setAiPanel] = useState<boolean | null>(null);
	const [extracting, setExtracting] = useState(false);
	const [extractionResult, setExtractionResult] = useState<
		"ai" | "local" | null
	>(null);
	const aiRequest = useRef(0);
	const aiInput = useRef<HTMLTextAreaElement>(null);
	const showAiPanel = !aiDisabled && (aiPanel ?? aiMode);
	const setOpen = async (next: boolean | null) => {
		if (!next) {
			aiRequest.current += 1;
			setExtracting(false);
			setAiPanel(null);
		}
		if (externalContext) {
			if (!next) externalContext.onClose();
		} else await setQueryOpen({ new: next, createAi: null });
	};
	const [mailThreadId, setMailThreadId] = useState(mailContext?.threadId);
	const [rebuildHistory, setRebuildHistory] = useState(true);
	const [manualName, setManualName] = useState<string | null>(
		mailContext?.companyName ?? null,
	);
	const [detectedName, setDetectedName] = useState("");
	const name = manualName ?? detectedName;
	const [manualWebsite, setManualWebsite] = useState<string | null>(null);
	const [detectedWebsite, setDetectedWebsite] = useState("");
	const website = manualWebsite ?? detectedWebsite;
	const websiteDomain = domainFromWebsite(website);
	const [lookupDomain, setLookupDomain] = useState("");
	const [customDraft, setCustomDraft] = useState<Record<string, string>>({});
	const [detectedProductRange, setDetectedProductRange] = useState<{
		fieldId: string;
		value: string;
	} | null>(null);
	const [shortName, setShortName] = useState("");
	const [manualCustomerNumber, setManualCustomerNumber] = useState<
		string | null
	>(null);
	const [companyPhone, setCompanyPhone] = useState("");
	const [fax, setFax] = useState("");
	const [manualCountry, setManualCountry] = useState<string | null>(null);
	const [detectedCountry, setDetectedCountry] = useState<{
		value: string;
		suggested: boolean;
	} | null>(null);
	const [city, setCity] = useState("");
	const [companyExtra, setCompanyExtra] = useState<
		Partial<Record<"address" | "industry" | "customerLevel", string>>
	>({});
	const faxId = useId();
	const [pasteText, setPasteText] = useState(
		externalContext?.text?.slice(0, 10000) ?? "",
	);
	const [uncertain, setUncertain] = useState<string[]>([]);
	const contactKey = useRef(1);
	const [contacts, setContacts] = useState<ContactDraft[]>(() => [
		{
			...newContactDraft(0),
			name: mailContext?.name ?? "",
			nickname: mailContext?.name ?? "",
			email: mailContext?.email ?? "",
			preservedFields: {
				name: Boolean(mailContext?.name),
				nickname: Boolean(mailContext?.name),
				email: Boolean(mailContext?.email),
			},
		},
	]);
	const [primaryContactKey, setPrimaryContactKey] = useState<number | null>(
		null,
	);
	const [tagIds, setTagIds] = useState<string[]>([]);
	const [creatingTag, setCreatingTag] = useState(false);
	const [groupIds, setGroupIds] = useState<string[]>([]);
	const [ownerId, setOwnerId] = useState("");
	const [poolGroupId, setPoolGroupId] = useState<string | null>(null);
	const [customerType, setCustomerType] = useState("LEAD");
	const [customerStage, setCustomerStage] = useState<{
		id: string;
		name: string;
		color: string;
	} | null>(null);
	const [businessType, setBusinessType] = useState<{
		id: string;
		name: string;
	} | null>(null);
	const [customerStarRating, setCustomerStarRating] = useState<number | null>(
		null,
	);
	const [manualLeadSources, setManualLeadSources] = useState<string[] | null>(
		null,
	);
	const [detectedLeadSource, setDetectedLeadSource] = useState<string | null>(
		null,
	);
	const [manualProductInterest, setManualProductInterest] = useState<
		string | null
	>(null);
	const [detectedProductInterest, setDetectedProductInterest] = useState("");
	const productInterest = manualProductInterest ?? detectedProductInterest;
	const uncertainName = manualName === null && uncertain.includes("name");
	const uncertainWebsite =
		manualWebsite === null && uncertain.includes("domain");
	const uncertainProductInterest =
		manualProductInterest === null && uncertain.includes("productInterest");
	const [mainProductCategoryIds, setMainProductCategoryIds] = useState<
		string[]
	>([]);
	const mainProductId = useId();
	const [purchaseIntent, setPurchaseIntent] =
		useState<CustomerPurchaseIntent | null>(null);
	const [annualPurchaseBand, setAnnualPurchaseBand] =
		useState<CustomerAnnualPurchaseBand | null>(null);
	const continueAfterCreate = useRef(false);
	const customerTypes = [
		{ value: "LEAD", label: t("company.type.lead") },
		{ value: "BUYER", label: t("company.type.buyer") },
		{ value: "DISTRIBUTOR", label: t("company.type.distributor") },
		{ value: "AGENT", label: t("company.type.agent") },
		{ value: "CUSTOMER", label: t("company.type.customer") },
	] as const;

	const nameId = useId();
	const formId = useId();
	const saveHintId = useId();
	const aiInputId = useId();
	const aiPanelId = useId();
	const websiteId = useId();
	const shortNameId = useId();
	const customerNumberId = useId();
	const companyPhoneId = useId();

	const me = useQuery(trpc.users.me.queryOptions());
	const canAssignOwner = access.can("company", "assign");
	const selectedOwnerId = canAssignOwner
		? ownerId || me.data?.id || UNASSIGNED
		: (me.data?.id ?? UNASSIGNED);
	const resolvedOwnerId =
		selectedOwnerId === UNASSIGNED ? null : selectedOwnerId;
	const users = useQuery({
		...trpc.users.list.queryOptions(),
		enabled: open && canAssignOwner,
	});
	const ownerOptions = (users.data ?? []).some(
		(user) => user.id === me.data?.id,
	)
		? (users.data ?? [])
		: [...(users.data ?? []), ...(me.data ? [me.data] : [])];
	const poolGroups = useQuery({
		...trpc.companies.creationPoolGroups.queryOptions({
			ownerId: resolvedOwnerId,
		}),
		enabled: open && !!me.data && access.can("company", "create"),
		refetchInterval: 15000,
	});
	const selectedPoolGroupId = poolGroups.data?.groups.some(
		(group) => group.id === poolGroupId,
	)
		? poolGroupId
		: (poolGroups.data?.defaultGroupId ?? null);
	const tagOptions = useQuery({
		...trpc.customerSettings.tagOptions.queryOptions(),
		enabled: open && access.can("company", "create"),
	});
	const groupOptions = useQuery({
		...trpc.customerSettings.groupOptions.queryOptions(),
		enabled: open && access.can("company", "create"),
	});
	const websiteMatches = useQuery({
		...trpc.companies.duplicateSearch.queryOptions({
			field: "WEBSITE",
			query: lookupDomain,
			page: 0,
			pageSize: 3,
		}),
		enabled:
			open &&
			lookupDomain === websiteDomain &&
			lookupDomain.length > 2 &&
			access.can("company", "read"),
	});
	const fieldDefinitions = useQuery({
		...trpc.customerFields.createOptions.queryOptions(),
		enabled: open && access.can("company", "create"),
	});
	const customerNumberPreview = useQuery({
		...trpc.companies.customerNumberPreview.queryOptions(),
		enabled:
			open &&
			access.can("company", "create") &&
			fieldPolicy.can("customerNumber", "create"),
		staleTime: 0,
	});
	const customerNumber =
		manualCustomerNumber ?? customerNumberPreview.data ?? "";
	const sourceOptions = useQuery({
		...trpc.customerSettings.sourceOptions.queryOptions({
			target: customerType === "LEAD" ? "LEAD" : "CUSTOMER",
		}),
		enabled: open && fieldPolicy.can("leadSource", "create"),
	});
	const editableFields = (fieldDefinitions.data ?? [])
		.filter((field) => fieldPolicy.can(`custom_${field.id}`))
		.sort(
			(left, right) =>
				priorityField(left.name) - priorityField(right.name) ||
				left.position - right.position,
		);
	const entryDateField = editableFields.find(
		(field) =>
			priorityField(field.name) === 0 &&
			(field.type === "TEXT" || field.type === "DATE") &&
			fieldPolicy.can(`custom_${field.id}`, "create"),
	);
	const defaultEntryDate =
		entryDateField && (aiMode || showAiPanel || extracting || extractionResult)
			? toDay(new Date())
			: "";
	const customFieldValue = (id: string) => {
		if (id === detectedProductRange?.fieldId)
			return customDraft[id] ?? detectedProductRange.value;
		return (
			customDraft[id] ?? (id === entryDateField?.id ? defaultEntryDate : "")
		);
	};

	const activeContacts = contacts.filter(
		(contact) =>
			contact.name.trim() !== "" ||
			contact.nickname.trim() !== "" ||
			contact.email.trim() !== "" ||
			contact.phone.trim() !== "" ||
			contact.socialUrl.trim() !== "" ||
			Object.values(contact.extra).some((value) => value.trim()),
	);
	const primaryContact =
		activeContacts.find((contact) => contact.key === primaryContactKey) ??
		activeContacts[0] ??
		contacts[0];
	const country =
		manualCountry ??
		detectedCountry?.value ??
		suggestCustomerCountry(
			websiteDomain,
			companyPhone,
			activeContacts.map((contact) => ({
				email: contact.email,
				phone: contactPhone(contact),
			})),
		);
	const showCountrySuggestion =
		country && manualCountry === null && (detectedCountry?.suggested ?? true);
	const matchedLeadSource = matchLeadSourceOption(
		detectedLeadSource,
		sourceOptions.data?.rows ?? [],
	);
	const leadSources =
		manualLeadSources ?? (matchedLeadSource ? [matchedLeadSource] : []);
	const leadSource = leadSources[0]?.trim() ?? "";
	const unavailableLeadSource =
		sourceOptions.data?.configured &&
		leadSources.some(
			(name) => !sourceOptions.data.rows.some((row) => row.name === name),
		);
	const contactPayload = [
		...activeContacts.filter((contact) => contact.key === primaryContact?.key),
		...activeContacts.filter((contact) => contact.key !== primaryContact?.key),
	].map((contact) => {
		const [firstName, ...lastParts] = contact.name.trim().split(/\s+/);
		const socialKey = `${contact.socialPlatform}Url` as const;
		const data = {
			...contact.extra,
			lastName: contact.extra.lastName?.trim() || lastParts.join(" "),
			nickname: contact.nickname.trim(),
			email: contact.email.trim(),
			phone: contactPhone(contact),
			[socialKey]: contact.socialUrl.trim() || contact.extra[socialKey],
		};
		return {
			firstName:
				firstName ||
				contact.nickname.trim() ||
				contact.email.split("@")[0] ||
				"Contact",
			...Object.fromEntries(
				Object.entries(data).filter(
					([key, value]) =>
						value?.trim() && fieldPolicy.can(`contact.${key}`, "create"),
				),
			),
		};
	});
	const missingCompany = fieldPolicy.missingBuiltin("company", {
		...companyExtra,
		name,
		domain: website,
		fax,
		shortName,
		customerNumber,
		phone: companyPhone,
		country,
		city,
		customerType,
		businessTypeId: businessType?.id,
		customerStageId: customerStage?.id,
		customerStarRating,
		leadSource,
		productInterest,
		mainProductCategoryIds,
		purchaseIntent,
		annualPurchaseBand,
	});
	const missingContact = contactPayload.flatMap((contact) =>
		fieldPolicy.missingBuiltin("contact", contact),
	);
	const canEnterContactEmail = fieldPolicy.can("contact.email", "create");
	const missingContactIdentity = activeContacts.some((contact) =>
		canEnterContactEmail
			? contact.email.trim() === ""
			: !contact.name.trim() && !contact.nickname.trim(),
	);
	const missingCustomFields = editableFields.filter(
		(field) =>
			field.required &&
			fieldPolicy.can(`custom_${field.id}`, "create") &&
			customFieldValue(field.id).trim() === "",
	);
	const canEnterSource = fieldPolicy.can("leadSource", "create");
	const missingRequiredFields = [
		...(!name.trim()
			? [localizeUiText(language, "公司名称", "Company name")]
			: []),
		...(fieldPolicy.can("country", "create") && !country.trim()
			? [localizeUiText(language, "国家地区", "Country")]
			: []),
		...(canEnterSource && !leadSource
			? [localizeUiText(language, "客户来源", "Customer source")]
			: []),
		...missingCustomFields.map((field) => field.name),
		...missingCompany.map(([, zh, en]) => localizeUiText(language, zh, en)),
		...(missingContactIdentity
			? [
					canEnterContactEmail
						? localizeUiText(language, "联系人邮箱", "Contact email")
						: localizeUiText(
								language,
								"联系人姓名或昵称",
								"Contact name or nickname",
							),
				]
			: []),
		...missingContact.map(([, zh, en]) => localizeUiText(language, zh, en)),
		...(poolGroups.data?.enabled && !selectedPoolGroupId
			? [localizeUiText(language, "公海组", "Public pool group")]
			: []),
	];
	const canCreate = access.can("company", "create");
	const settingsFailed =
		fieldPolicy.failed ||
		poolGroups.isError ||
		fieldDefinitions.isError ||
		(canEnterSource && sourceOptions.isError);
	const settingsPending =
		access.pending ||
		fieldPolicy.pending ||
		poolGroups.isPending ||
		fieldDefinitions.isPending ||
		(canEnterSource && sourceOptions.isPending);
	let saveHint: string | null = null;
	if (!access.pending && !canCreate) {
		saveHint = localizeUiText(
			language,
			"当前账号没有新建客户的权限。",
			"Your account does not have permission to create customers.",
		);
	} else if (settingsFailed) {
		saveHint = localizeUiText(
			language,
			"无法读取新建客户所需的设置，请重试。",
			"Customer creation settings could not be loaded. Please try again.",
		);
	} else if (settingsPending) {
		saveHint = localizeUiText(
			language,
			"正在读取新建客户所需的设置…",
			"Loading customer creation settings…",
		);
	} else if (canEnterSource && unavailableLeadSource) {
		saveHint = localizeUiText(
			language,
			"请移除已不可用的来源后再保存。",
			"Remove unavailable sources before saving.",
		);
	} else if (missingRequiredFields.length) {
		const names = [...new Set(missingRequiredFields)].join(
			language === "en" ? ", " : "、",
		);
		saveHint = localizeUiText(
			language,
			{ parts: ["请补全必填项：", "。"], values: [names] },
			`Complete the required fields: ${names}.`,
		);
	} else if (contacts.some((contact) => contact.preparingImage)) {
		saveHint = localizeUiText(
			language,
			"正在处理联系人图片…",
			"Preparing contact images…",
		);
	}

	function updateContact(
		key: number,
		patch: Partial<ContactDraft>,
		preserveField?: ContactPrefillField,
	) {
		setContacts((current) =>
			current.map((contact) => {
				if (contact.key !== key) return contact;
				return {
					...contact,
					...patch,
					preservedFields: preserveField
						? { ...contact.preservedFields, [preserveField]: true }
						: contact.preservedFields,
				};
			}),
		);
	}

	function addContact() {
		contactKey.current += 1;
		setContacts((current) => [...current, newContactDraft(contactKey.current)]);
	}

	function removeContact(key: number) {
		if (key === primaryContactKey) setPrimaryContactKey(null);
		if (contacts.length === 1) {
			contactKey.current += 1;
			setContacts([newContactDraft(contactKey.current)]);
			return;
		}
		setContacts((current) => current.filter((contact) => contact.key !== key));
	}

	function resetForm() {
		setManualName(null);
		setDetectedName("");
		setManualWebsite(null);
		setDetectedWebsite("");
		setLookupDomain("");
		setCustomDraft({});
		setDetectedProductRange(null);
		setShortName("");
		setManualCustomerNumber(null);
		setCompanyPhone("");
		setFax("");
		setManualCountry(null);
		setDetectedCountry(null);
		setCity("");
		setCompanyExtra({});
		setOwnerId("");
		setPoolGroupId(null);
		setCustomerType("LEAD");
		setBusinessType(null);
		setCustomerStage(null);
		setCustomerStarRating(null);
		setManualLeadSources(null);
		setDetectedLeadSource(null);
		setPrimaryContactKey(null);
		setManualProductInterest(null);
		setDetectedProductInterest("");
		setMainProductCategoryIds([]);
		setPurchaseIntent(null);
		setAnnualPurchaseBand(null);
		contactKey.current += 1;
		setContacts([newContactDraft(contactKey.current)]);
		setTagIds([]);
		setGroupIds([]);
		setPasteText("");
		setUncertain([]);
		setExtractionResult(null);
	}

	const duplicate = useCustomerDuplicateConfirmation<
		RouterInputs["companies"]["create"]
	>((input, duplicateConfirmation) =>
		create.mutate({ ...input, duplicateConfirmation }),
	);
	const assignGroups = useMutation(
		trpc.customerSettings.assignGroups.mutationOptions(),
	);
	const create = useMutation(
		trpc.companies.create.mutationOptions({
			onSuccess: async (company) => {
				duplicate.clear();
				await cache.company(company.id);
				if (groupIds.length) {
					try {
						await assignGroups.mutateAsync({
							companyId: company.id,
							groupIds,
							expectedGroupIds: [],
						});
						await cache.company(company.id);
					} catch {
						toast.error(
							localizeUiText(
								language,
								"客户已创建，但分组没有保存",
								"Customer created, but groups were not saved",
							),
						);
					}
				}
				toast.success(`${company.name} added.`);
				const keepOpen = continueAfterCreate.current;
				continueAfterCreate.current = false;
				resetForm();
				if (mailContext) {
					setMailThreadId(undefined);
					await mailContext.onCreated();
					if (!keepOpen) await setOpen(null);
					return;
				}
				if (keepOpen) return;
				assistantContext?.onCreated();
				await setOpen(null);
				openRecord({ kind: "company", id: company.id });
			},
			onError: (error, input) => {
				continueAfterCreate.current = false;
				if (!duplicate.handle(error, input)) toast.error(error.message);
			},
		}),
	);
	const blocked =
		!canCreate || create.isPending || extracting || saveHint !== null;

	const aiFill = useMutation(trpc.companies.aiExtract.mutationOptions());
	const canExtract =
		!aiDisabled &&
		access.can("company", "create") &&
		!fieldPolicy.pending &&
		!fieldPolicy.failed &&
		!fieldDefinitions.isPending &&
		(!fieldPolicy.can("leadSource", "create") || !sourceOptions.isPending);

	function applyExtraction(
		parsed: ParsedLead,
		contactId: number | undefined,
		hasModelResult: boolean,
	) {
		if (fieldPolicy.can("website", "create")) setDetectedWebsite(parsed.domain);
		if (contactId !== undefined && access.can("contact", "create")) {
			const extractedPhone = fieldPolicy.can("contact.phone", "create")
				? (parsed.phone ?? "")
				: "";
			const phoneParts = splitLeadPhone(extractedPhone) ?? {
				phoneCode: NO_CODE,
				phone: extractedPhone,
			};
			const personName = parsed.personName ?? "";
			const contactFields = {
				name: fieldPolicy.can("contact.name", "create") ? personName : "",
				nickname: fieldPolicy.can("contact.nickname", "create")
					? personName
					: "",
				email: fieldPolicy.can("contact.email", "create")
					? (parsed.email ?? "")
					: "",
			};
			setContacts((current) =>
				current.map((contact) => {
					if (contact.key !== contactId) return contact;
					const { preservedFields } = contact;
					return {
						...contact,
						name: preservedFields.name ? contact.name : contactFields.name,
						nickname: preservedFields.nickname
							? contact.nickname
							: contactFields.nickname,
						email: preservedFields.email ? contact.email : contactFields.email,
						phoneCode: preservedFields.phoneCode
							? contact.phoneCode
							: phoneParts.phoneCode,
						phone: preservedFields.phone ? contact.phone : phoneParts.phone,
					};
				}),
			);
		}
		if (fieldPolicy.can("country", "create")) {
			const region = resolveCustomerImportCountry(parsed.country)?.chinese;
			setDetectedCountry({
				value:
					region ??
					suggestCustomerCountry(domainFromWebsite(parsed.domain), "", [
						{ email: parsed.email ?? "", phone: parsed.phone ?? "" },
					]),
				suggested: !region,
			});
		}
		if (fieldPolicy.can("productInterest", "create"))
			setDetectedProductInterest(
				hasModelResult && !parsed.productRange
					? ""
					: (parsed.productInterest ?? parsed.productRange ?? ""),
			);
		const rangeField = editableFields.find(
			(field) => field.type === "TEXT" && priorityField(field.name) === 1,
		);
		if (rangeField && fieldPolicy.can(`custom_${rangeField.id}`, "create"))
			setDetectedProductRange({
				fieldId: rangeField.id,
				value: parsed.productRange ?? "",
			});
	}

	async function extractCustomer() {
		const text = pasteText.trim();
		if (!text || extracting || create.isPending || !canExtract) return;
		const request = ++aiRequest.current;
		const contactId = primaryContact?.key;
		setExtracting(true);
		setExtractionResult(null);
		const parsed = await aiFill.mutateAsync({ text }).catch(() => null);
		if (request !== aiRequest.current) return;
		const local = parseLeadText(text);
		const verifiedModelName = parsed?.uncertain.includes("name")
			? null
			: parsed;
		if (fieldPolicy.can("name", "create"))
			setDetectedName(resolveLeadCompanyName(text, local, verifiedModelName));
		applyExtraction(
			{
				...(parsed ?? local),
				...resolveLeadContact(text, local, parsed),
			},
			contactId,
			parsed !== null,
		);
		if (fieldPolicy.can("leadSource", "create"))
			setDetectedLeadSource(explicitLeadSource(text));
		setUncertain(
			(parsed?.uncertain ?? []).filter((key) => key !== "name" || !local.name),
		);
		setExtractionResult(parsed ? "ai" : "local");
		setExtracting(false);
	}

	function submit() {
		if (fieldPolicy.pending || fieldPolicy.failed) return;
		if (blocked) return;
		create.mutate(
			fieldPolicy.filterPatch(
				{
					...companyExtra,
					...(mailThreadId
						? {
								mailContext: {
									threadId: mailThreadId,
									rebuildHistory,
									...(mailContext?.source
										? { source: mailContext.source }
										: {}),
								},
							}
						: {}),
					name,
					fax: fax.trim() || null,
					shortName: shortName.trim() || null,
					customerNumber: manualCustomerNumber?.trim() || null,
					phone: companyPhone.trim() || null,
					domain: website || undefined,
					country: country.trim() || null,
					city: city.trim() || null,
					ownerId: resolvedOwnerId,
					poolGroupId: poolGroups.data?.enabled
						? selectedPoolGroupId
						: undefined,
					customerType: customerType as never,
					businessTypeId: businessType?.id ?? null,
					customerStageId: customerStage?.id ?? null,
					customerStarRating,
					leadSource: leadSource || null,
					...(leadSources.length > 1
						? { additionalLeadSources: leadSources.slice(1) }
						: {}),
					...(tagIds.length && fieldPolicy.can("customerTags", "create")
						? { tagIds }
						: {}),
					productInterest: productInterest || null,
					mainProductCategoryIds,
					purchaseIntent,
					annualPurchaseBand,
					...(editableFields.length
						? {
								customFields: Object.fromEntries(
									editableFields.map((field) => [
										field.id,
										customFieldValue(field.id).trim() || null,
									]),
								),
							}
						: {}),
					...(contactPayload.length ? { contacts: contactPayload } : {}),
				},
				"create",
			),
		);
	}

	return (
		<Sheet
			modal={mailContext ? false : undefined}
			open={open}
			onOpenChange={(next) => {
				if (create.isPending) return;
				if (!next) {
					duplicate.clear();
					if (!externalContext) resetForm();
				}
				void setOpen(next || null);
			}}
		>
			{showTrigger && (
				<SheetTrigger asChild>
					<Button
						disabled={!access.can("company", "create")}
						title={!access.can("company", "create") ? access.reason : undefined}
					>
						<Icon icon={Add} data-icon="inline-start" />
						{t("company.new")}
					</Button>
				</SheetTrigger>
			)}
			<SheetContent
				side="right"
				size="customer-create"
				surface="customer"
				data-customer-create
				data-mail-customer-create={mailContext ? "true" : undefined}
				onCloseAutoFocus={mailContext?.onCloseAutoFocus}
				onInteractOutside={
					mailContext ? (event) => event.preventDefault() : undefined
				}
				onOpenAutoFocus={(event) => {
					if (!aiMode || !aiInput.current) return;
					event.preventDefault();
					aiInput.current.focus();
				}}
				closeLabel={t("common.close")}
			>
				{duplicate.dialog}
				<Dialog open={creatingTag} onOpenChange={setCreatingTag}>
					<DialogContent
						onCloseAutoFocus={(event) => {
							const trigger = document.getElementById("create-company-tags");
							if (!trigger) return;
							event.preventDefault();
							trigger.focus();
						}}
					>
						<DialogHeader>
							<DialogTitle>
								{localizeUiText(language, "新建标签", "Create tag")}
							</DialogTitle>
							<DialogDescription>
								{canManageCustomerSettings
									? localizeUiText(
											language,
											"创建公司标签并加入当前表单的选择。",
											"Create a company tag and select it in this form.",
										)
									: localizeUiText(
											language,
											"创建我的标签并加入当前表单的选择。",
											"Create a personal tag and select it in this form.",
										)}
							</DialogDescription>
						</DialogHeader>
						{creatingTag && (
							<CustomerTagForm
								scope={canManageCustomerSettings ? "COMPANY" : "PRIVATE"}
								disabled={!canCreateTag}
								onRefresh={() =>
									client.invalidateQueries({
										queryKey: trpc.customerSettings.tagOptions.queryKey(),
									})
								}
								onSaved={async (tag) => {
									client.setQueryData(
										trpc.customerSettings.tagOptions.queryKey(),
										(current) =>
											current?.some(({ id }) => id === tag.id)
												? current
												: [...(current ?? []), tag],
									);
									setTagIds((current) =>
										current.includes(tag.id) ? current : [...current, tag.id],
									);
									setCreatingTag(false);
									await client.invalidateQueries({
										queryKey: trpc.customerSettings.pathKey(),
									});
								}}
							/>
						)}
					</DialogContent>
				</Dialog>
				<SheetHeader>
					<SheetTitle>
						{aiMode
							? localizeUiText(
									language,
									"AI 新建客户",
									"Create customer with AI",
								)
							: mailContext
								? localizeUiText(language, "添加为客户", "Add as customer")
								: t("company.new")}
					</SheetTitle>
					<SheetDescription className="sr-only">
						{t("company.description")}
					</SheetDescription>
				</SheetHeader>

				<form
					id={formId}
					className="flex-1 overflow-y-auto px-4"
					onSubmit={(event) => {
						event.preventDefault();
						submit();
					}}
				>
					{aiDisabled && aiMode ? (
						<p role="status" className="mb-4 text-sm text-muted-foreground">
							{t("settings.aiOff")}
						</p>
					) : null}
					<div
						hidden={aiDisabled}
						className="mb-4 rounded-lg border bg-muted/30 px-3 py-2"
					>
						<Button
							type="button"
							variant="ghost"
							size="sm"
							aria-expanded={showAiPanel}
							aria-controls={aiPanelId}
							onClick={() => {
								setAiPanel(!showAiPanel);
								if (!showAiPanel)
									requestAnimationFrame(() => aiInput.current?.focus());
							}}
						>
							<Sparkles data-icon="inline-start" />
							{localizeUiText(
								language,
								"AI 识别客户资料",
								"Extract customer details with AI",
							)}
							<ChevronDown
								aria-hidden="true"
								className={showAiPanel ? "rotate-180" : undefined}
							/>
						</Button>
						<div id={aiPanelId} hidden={!showAiPanel}>
							<Field className="mt-2">
								<FieldLabel htmlFor={aiInputId}>
									{localizeUiText(
										language,
										"邮件正文或客户资料",
										"Email or customer details",
									)}
								</FieldLabel>
								<Textarea
									id={aiInputId}
									ref={aiInput}
									value={pasteText}
									onChange={(event) => setPasteText(event.target.value)}
									rows={3}
									maxLength={10000}
									className="max-h-40"
									placeholder={localizeUiText(
										language,
										"粘贴询盘、邮件签名或公司介绍",
										"Paste an inquiry, email signature, or company introduction",
									)}
									disabled={extracting}
								/>
								<div className="flex flex-wrap items-center gap-3">
									<Button
										type="button"
										size="sm"
										variant="outline"
										disabled={
											!canExtract ||
											extracting ||
											create.isPending ||
											!pasteText.trim()
										}
										onClick={() => void extractCustomer()}
									>
										{extracting ? t("common.loading") : t("company.fillWithAI")}
									</Button>
									{extractionResult ? (
										<p role="status" className="text-sm text-muted-foreground">
											{extractionResult === "ai"
												? t("company.aiParsed")
												: t("company.aiUnavailable")}
										</p>
									) : null}
								</div>
							</Field>
						</div>
					</div>
					<div data-slot="customer-create-layout">
						<section data-slot="customer-create-company">
							<h3>
								{localizeUiText(
									language,
									"公司常用信息",
									"Company information",
								)}
							</h3>
							<FieldGroup>
								<CustomerFieldGate
									field={"website"}
									object="company"
									action="create"
								>
									<Field data-uncertain={uncertainWebsite || undefined}>
										<FieldLabel htmlFor={websiteId}>
											{localizeUiText(language, "公司网址", "Website")}
											{uncertainWebsite ? (
												<span className="ml-1 font-normal text-amber-600">
													· {t("company.uncertain")}
												</span>
											) : null}
										</FieldLabel>
										<Input
											id={websiteId}
											value={website}
											onChange={(event) => setManualWebsite(event.target.value)}
											onBlur={() => {
												const domain = domainFromWebsite(website);
												setLookupDomain(domain ?? "");
												if (
													!aiMode &&
													!showAiPanel &&
													!extracting &&
													!extractionResult &&
													domain &&
													name.trim() === ""
												)
													setDetectedName(nameFromDomain(domain));
											}}
											placeholder="https://example.com"
											autoComplete="off"
											inputMode="url"
											className={
												uncertainWebsite
													? "border-amber-400 ring-amber-400/30 focus-visible:border-amber-400 focus-visible:ring-amber-400/40"
													: undefined
											}
										/>
										<FieldDescription>
											{localizeUiText(
												language,
												"可以填写完整网址，系统会提取为唯一域名。",
												"Enter a full address; the domain is extracted automatically.",
											)}
										</FieldDescription>
										{lookupDomain === websiteDomain &&
										websiteMatches.data &&
										websiteMatches.data.rows.length > 0 ? (
											<FieldDescription data-slot="customer-create-duplicate">
												{localizeUiText(
													language,
													"该网址已有客户：",
													"Existing customers with this website: ",
												)}
												{websiteMatches.data.rows
													.slice(0, 3)
													.map((row) => row.name)
													.join("、")}
												{websiteMatches.data.rows[0]?.poolState ===
												"PRIVATE" ? (
													<Button
														type="button"
														variant="link"
														size="sm"
														onClick={() =>
															openRecord({
																kind: "company",
																id: websiteMatches.data?.rows[0]?.id ?? "",
															})
														}
													>
														{localizeUiText(language, "打开", "Open")}
													</Button>
												) : null}
											</FieldDescription>
										) : null}
									</Field>
								</CustomerFieldGate>

								<CustomerFieldGate
									field={"name"}
									object="company"
									action="create"
								>
									<Field data-uncertain={uncertainName || undefined}>
										<FieldLabel htmlFor={nameId}>
											{localizeUiText(language, "公司名称", "Company name")}{" "}
											<span className="text-destructive">*</span>
											{uncertainName ? (
												<span className="ml-1 font-normal text-amber-600">
													· {t("company.uncertain")}
												</span>
											) : null}
										</FieldLabel>
										<Input
											id={nameId}
											value={name}
											onChange={(event) => setManualName(event.target.value)}
											placeholder="Acme Imports"
											autoComplete="off"
											required
											className={
												uncertainName
													? "border-amber-400 ring-amber-400/30 focus-visible:border-amber-400 focus-visible:ring-amber-400/40"
													: undefined
											}
										/>
									</Field>
								</CustomerFieldGate>

								<CustomerFieldGate
									field={"shortName"}
									object="company"
									action="create"
								>
									<Field>
										<FieldLabel htmlFor={shortNameId}>
											{localizeUiText(language, "简称", "Short name")}
										</FieldLabel>
										<Input
											id={shortNameId}
											value={shortName}
											onChange={(event) => setShortName(event.target.value)}
											maxLength={200}
											autoComplete="off"
										/>
									</Field>
								</CustomerFieldGate>

								<CustomerFieldGate
									field={"country"}
									object="company"
									action="create"
								>
									<Field>
										<FieldLabel htmlFor="create-company-country">
											{localizeUiText(language, "国家地区", "Country")}{" "}
											<span className="text-destructive">*</span>
										</FieldLabel>
										<CustomerCountrySelect
											id="create-company-country"
											value={country}
											disabled={create.isPending}
											showFlag
											onChange={setManualCountry}
											placeholder={localizeUiText(language, "请选择", "Select")}
										/>
										{showCountrySuggestion ? (
											<FieldDescription>
												{localizeUiText(
													language,
													"已根据域名或国际电话区号识别，可手动修改。",
													"Suggested from the domain or international phone number.",
												)}
											</FieldDescription>
										) : null}
									</Field>
								</CustomerFieldGate>

								<CustomerFieldGate
									field={"leadSource"}
									object="company"
									action="create"
								>
									<Field>
										<FieldLabel htmlFor="create-company-source">
											{localizeUiText(language, "客户来源", "Customer source")}{" "}
											<span className="text-destructive">*</span>
										</FieldLabel>
										<CustomerSourceMultiSelect
											id="create-company-source"
											value={leadSources}
											target={customerType === "LEAD" ? "LEAD" : "CUSTOMER"}
											onChange={setManualLeadSources}
											settingsHref={
												canManageCustomerSettings
													? workspaceUrl("/settings/sources")
													: undefined
											}
											disabled={
												create.isPending ||
												!fieldPolicy.can("leadSource", "create")
											}
										/>
									</Field>
								</CustomerFieldGate>

								<CustomerFieldGate field="customerTags" action="create">
									<Field>
										<FieldLabel htmlFor="create-company-tags">
											{localizeUiText(language, "客户标签", "Customer tags")}
										</FieldLabel>
										<FilterMultiSelect
											id="create-company-tags"
											value={tagIds}
											onChange={setTagIds}
											selectedLabels
											variant="field"
											action={
												canCreateTag && tagIds.length < 100
													? {
															label: localizeUiText(
																language,
																"新建标签",
																"Create tag",
															),
															onClick: () => setCreatingTag(true),
														}
													: undefined
											}
											disabled={
												create.isPending ||
												tagOptions.isPending ||
												!fieldPolicy.can("customerTags", "create")
											}
											selection={
												<CustomerTagList
													tags={(tagOptions.data ?? []).filter((tag) =>
														tagIds.includes(tag.id),
													)}
													max={3}
												/>
											}
											options={(tagOptions.data ?? []).map((tag) => ({
												value: tag.id,
												label: tag.name,
												display: (
													<CustomerTag name={tag.name} color={tag.color} />
												),
											}))}
											labels={{
												placeholder: localizeUiText(
													language,
													"请选择",
													"Select",
												),
												search: localizeUiText(
													language,
													"搜索标签",
													"Search tags",
												),
												empty: localizeUiText(
													language,
													"没有匹配的标签",
													"No matching tags",
												),
												selected: localizeUiText(language, "已选", "Selected"),
												clear: localizeUiText(language, "清空", "Clear"),
												done: localizeUiText(language, "完成", "Done"),
											}}
										/>
									</Field>
								</CustomerFieldGate>

								<Field>
									<FieldLabel htmlFor="create-company-groups">
										{localizeUiText(language, "客户分组", "Customer groups")}
									</FieldLabel>
									<FilterMultiSelect
										id="create-company-groups"
										value={groupIds}
										onChange={setGroupIds}
										options={(groupOptions.data ?? []).map((group) => ({
											value: group.id,
											label: group.name,
										}))}
										labels={{
											placeholder: localizeUiText(language, "请选择", "Select"),
											search: localizeUiText(
												language,
												"搜索分组",
												"Search groups",
											),
											empty: localizeUiText(
												language,
												"没有匹配的分组",
												"No matching groups",
											),
											selected: localizeUiText(language, "已选", "Selected"),
											clear: localizeUiText(language, "清空", "Clear"),
											done: localizeUiText(language, "完成", "Done"),
										}}
									/>
								</Field>

								<CustomerFieldGate field="customerStageId" action="create">
									<Field>
										<FieldLabel htmlFor="create-company-stage">
											{localizeUiText(language, "客户阶段", "Customer stage")}{" "}
											{fieldPolicy.required("customerStageId") ? (
												<span className="text-destructive">*</span>
											) : null}
										</FieldLabel>
										<CustomerStagePicker
											id="create-company-stage"
											variant="search"
											settingsHref={
												canManageCustomerSettings
													? workspaceUrl("/companies/settings?tab=stages")
													: undefined
											}
											value={customerStage}
											placeholder={localizeUiText(language, "请选择", "Select")}
											disabled={
												create.isPending || !access.can("company", "create")
											}
											onChange={setCustomerStage}
										/>
									</Field>
								</CustomerFieldGate>

								<CustomerFieldGate
									field={"customerStarRating"}
									object="company"
									action="create"
								>
									<Field>
										<FieldLabel htmlFor="create-company-rating">
											{localizeUiText(language, "客户星级", "Customer rating")}
										</FieldLabel>
										<StarRating
											id="create-company-rating"
											label={localizeUiText(
												language,
												"客户星级",
												"Customer rating",
											)}
											value={customerStarRating}
											disabled={
												create.isPending || !access.can("company", "create")
											}
											onValueChange={setCustomerStarRating}
										/>
									</Field>
								</CustomerFieldGate>

								<CustomerFieldGate
									field={"customerNumber"}
									object="company"
									action="create"
								>
									<Field>
										<FieldLabel htmlFor={customerNumberId}>
											{localizeUiText(language, "客户编号", "Customer number")}{" "}
											{fieldPolicy.required("customerNumber") ? (
												<span className="text-destructive">*</span>
											) : null}
										</FieldLabel>
										<Input
											id={customerNumberId}
											value={customerNumber}
											onChange={(event) =>
												setManualCustomerNumber(event.target.value)
											}
											placeholder={localizeUiText(
												language,
												"留空自动生成",
												"Generated when blank",
											)}
											maxLength={100}
											autoComplete="off"
										/>
										{manualCustomerNumber === null && customerNumber ? (
											<FieldDescription>
												{localizeUiText(
													language,
													"预览编号，保存时分配。",
													"Preview only. The number is assigned on save.",
												)}
											</FieldDescription>
										) : null}
									</Field>
								</CustomerFieldGate>

								{editableFields.map((field) => (
									<CustomerFieldGate
										key={field.id}
										field={`custom_${field.id}`}
										object="company"
										action="create"
									>
										<Field key={field.id}>
											<FieldLabel htmlFor={`custom-${field.id}`}>
												{field.name}{" "}
												{field.required ? (
													<span className="text-destructive">*</span>
												) : null}
											</FieldLabel>
											<Input
												id={`custom-${field.id}`}
												type={field.type === "DATE" ? "date" : "text"}
												inputMode={
													field.type === "NUMBER" ? "decimal" : undefined
												}
												value={customFieldValue(field.id)}
												onChange={(event) =>
													setCustomDraft((current) => ({
														...current,
														[field.id]: event.target.value,
													}))
												}
												disabled={create.isPending}
											/>
										</Field>
									</CustomerFieldGate>
								))}

								<CustomerFieldGate
									field={"phone"}
									object="company"
									action="create"
								>
									<Field>
										<FieldLabel htmlFor={companyPhoneId}>
											{localizeUiText(language, "座机", "Phone")}
										</FieldLabel>
										<Input
											id={companyPhoneId}
											type="tel"
											value={companyPhone}
											onChange={(event) => setCompanyPhone(event.target.value)}
											maxLength={100}
											autoComplete="off"
										/>
									</Field>
								</CustomerFieldGate>

								<details data-slot="customer-create-extra">
									<summary>
										{localizeUiText(
											language,
											"展开全部（选填）",
											"More fields (optional)",
										)}
									</summary>
									<FieldGroup>
										<Field>
											<FieldLabel htmlFor="create-company-type">
												{localizeUiText(language, "客户分类", "Classification")}
											</FieldLabel>
											<Select
												value={customerType}
												onValueChange={setCustomerType}
											>
												<SelectTrigger id="create-company-type">
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{customerTypes.map((type) => (
														<SelectItem key={type.value} value={type.value}>
															{type.label}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</Field>

										<Field>
											<FieldLabel htmlFor="create-company-business-type">
												{localizeUiText(language, "客户类型", "Business type")}
											</FieldLabel>
											<CustomerBusinessTypePicker
												id="create-company-business-type"
												value={businessType}
												disabled={
													create.isPending || !access.can("company", "create")
												}
												onChange={setBusinessType}
											/>
										</Field>

										<CustomerFieldGate
											field={"city"}
											object="company"
											action="create"
										>
											<Field>
												<FieldLabel htmlFor="create-company-city">
													{localizeUiText(language, "城市", "City")}
												</FieldLabel>
												<Input
													id="create-company-city"
													value={city}
													disabled={create.isPending}
													onChange={(event) => setCity(event.target.value)}
													maxLength={100}
												/>
											</Field>
										</CustomerFieldGate>

										<Field>
											<FieldLabel htmlFor="create-company-purchase-intent">
												{localizeUiText(
													language,
													"采购意向",
													"Purchase intent",
												)}
											</FieldLabel>
											<Select
												value={purchaseIntent ?? UNASSIGNED}
												disabled={
													create.isPending || !access.can("company", "create")
												}
												onValueChange={(value) => {
													if (value === UNASSIGNED) setPurchaseIntent(null);
													else if (isCustomerPurchaseIntent(value))
														setPurchaseIntent(value);
												}}
											>
												<SelectTrigger id="create-company-purchase-intent">
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													<SelectItem value={UNASSIGNED}>
														{localizeUiText(language, "未设置", "Not set")}
													</SelectItem>
													{customerPurchaseIntentOptions(language).map(
														(option) => (
															<SelectItem
																key={option.value}
																value={option.value}
															>
																{option.label}
															</SelectItem>
														),
													)}
												</SelectContent>
											</Select>
										</Field>

										<Field>
											<FieldLabel htmlFor="create-company-annual-purchase">
												{localizeUiText(
													language,
													"年采购额",
													"Annual purchases",
												)}
											</FieldLabel>
											<Select
												value={annualPurchaseBand ?? UNASSIGNED}
												disabled={
													create.isPending || !access.can("company", "create")
												}
												onValueChange={(value) => {
													if (value === UNASSIGNED) setAnnualPurchaseBand(null);
													else if (isCustomerAnnualPurchaseBand(value))
														setAnnualPurchaseBand(value);
												}}
											>
												<SelectTrigger id="create-company-annual-purchase">
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													<SelectItem value={UNASSIGNED}>
														{localizeUiText(language, "未设置", "Not set")}
													</SelectItem>
													{customerAnnualPurchaseOptions(language).map(
														(option) => (
															<SelectItem
																key={option.value}
																value={option.value}
															>
																{option.label}
															</SelectItem>
														),
													)}
												</SelectContent>
											</Select>
										</Field>

										<Field>
											<FieldLabel htmlFor={mainProductId}>
												{localizeUiText(language, "主营产品", "Main products")}
											</FieldLabel>
											<CustomerMainProductPicker
												id={mainProductId}
												values={mainProductCategoryIds}
												onChange={setMainProductCategoryIds}
												disabled={
													create.isPending || !access.can("company", "create")
												}
											/>
										</Field>

										<CustomerFieldGate
											field={"productInterest"}
											object="company"
											action="create"
										>
											<Field
												data-uncertain={uncertainProductInterest || undefined}
											>
												<FieldLabel htmlFor="create-company-product">
													{t("company.productInterest")}
													{uncertainProductInterest ? (
														<span className="ml-1 font-normal text-amber-600">
															· {t("company.uncertain")}
														</span>
													) : null}
												</FieldLabel>
												<Input
													id="create-company-product"
													value={productInterest}
													onChange={(event) =>
														setManualProductInterest(event.target.value)
													}
													placeholder={t("deal.productPlaceholder")}
													className={
														uncertainProductInterest
															? "border-amber-400 ring-amber-400/30 focus-visible:border-amber-400 focus-visible:ring-amber-400/40"
															: undefined
													}
												/>
											</Field>
										</CustomerFieldGate>

										<Field>
											<FieldLabel htmlFor="create-company-owner">
												{t("company.owner")}
											</FieldLabel>
											<Select
												value={selectedOwnerId}
												disabled={!canAssignOwner || create.isPending}
												onValueChange={(value) => {
													setOwnerId(value);
													setPoolGroupId(null);
												}}
											>
												<SelectTrigger id="create-company-owner">
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{canAssignOwner ? (
														<SelectItem value={UNASSIGNED}>
															{t("common.unassigned")}
														</SelectItem>
													) : null}
													{ownerOptions.map((user) => (
														<SelectItem key={user.id} value={user.id}>
															{user.name}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</Field>

										{poolGroups.data?.enabled ? (
											<Field>
												<FieldLabel htmlFor="create-company-pool-group">
													{localizeUiText(
														language,
														"公海组",
														"Public pool group",
													)}
												</FieldLabel>
												<Select
													value={selectedPoolGroupId ?? ""}
													onValueChange={setPoolGroupId}
													disabled={create.isPending || poolGroups.isFetching}
												>
													<SelectTrigger id="create-company-pool-group">
														<SelectValue
															placeholder={localizeUiText(
																language,
																"请选择客户归属公海组",
																"Select a public pool group",
															)}
														/>
													</SelectTrigger>
													<SelectContent>
														{poolGroups.data.groups.map((group) => (
															<SelectItem key={group.id} value={group.id}>
																{group.name}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
												<FieldDescription>
													{localizeUiText(
														language,
														"负责人属于多个公海组时，请选择本客户的归属。",
														"Choose where this customer belongs when the owner is in several public pool groups.",
													)}
												</FieldDescription>
											</Field>
										) : null}
										{poolGroups.isError ? (
											<FieldDescription>
												{poolGroups.error.message}
											</FieldDescription>
										) : null}

										<CustomerFieldGate
											field={"fax"}
											object="company"
											action="create"
										>
											<Field>
												<FieldLabel htmlFor={faxId}>
													{localizeUiText(language, "传真", "Fax")}
												</FieldLabel>
												<Input
													id={faxId}
													type="tel"
													maxLength={200}
													value={fax}
													onChange={(event) => setFax(event.target.value)}
												/>
											</Field>
										</CustomerFieldGate>
									</FieldGroup>
								</details>

								<RequiredBuiltinInputs
									fields={["address", "industry", "customerLevel"] as const}
									values={companyExtra}
									onChange={(key, value) =>
										setCompanyExtra((current) => ({ ...current, [key]: value }))
									}
								/>
								<BuiltinFieldNotice fields={missingCompany} />
							</FieldGroup>
						</section>

						<section data-slot="customer-create-contact">
							<div data-slot="customer-create-contact-heading">
								<h3>
									{localizeUiText(
										language,
										`${mailContext ? "联系人" : "联系人信息"}(${contacts.length})`,
										`Contacts (${contacts.length})`,
									)}
								</h3>
							</div>
							{contacts.map((contact, index) => (
								<div key={contact.key} data-slot="customer-create-contact-card">
									<div data-slot="customer-create-contact-card-heading">
										<span>
											{localizeUiText(
												language,
												mailContext
													? `${index + 1} ${contact.nickname || contact.name || contact.email}`
													: `联系人 ${index + 1}`,
												`Contact ${index + 1}`,
											)}
										</span>
										{contact.key === primaryContact?.key ? (
											<span data-slot="customer-create-primary-badge">
												{localizeUiText(language, "主", "Primary")}
											</span>
										) : (
											<Button
												type="button"
												variant="ghost"
												size="sm"
												onClick={() => removeContact(contact.key)}
											>
												{localizeUiText(language, "移除", "Remove")}
											</Button>
										)}
									</div>
									<FieldGroup>
										<CustomerFieldGate
											field="contact.nickname"
											object={"company"}
											action="create"
										>
											<Field>
												<FieldLabel htmlFor={`contact-${contact.key}-nickname`}>
													{localizeUiText(language, "昵称", "Nickname")}
												</FieldLabel>
												<Input
													id={`contact-${contact.key}-nickname`}
													value={contact.nickname}
													onChange={(event) =>
														updateContact(
															contact.key,
															{ nickname: event.target.value },
															"nickname",
														)
													}
													maxLength={100}
													autoComplete="off"
												/>
											</Field>
										</CustomerFieldGate>
										<CustomerFieldGate
											field="contact.email"
											object={"company"}
											action="create"
										>
											<Field>
												<FieldLabel htmlFor={`contact-${contact.key}-email`}>
													{t("contact.email")}{" "}
													<span className="text-destructive">*</span>
												</FieldLabel>
												<Input
													id={`contact-${contact.key}-email`}
													type="email"
													value={contact.email}
													onChange={(event) =>
														updateContact(
															contact.key,
															{ email: event.target.value },
															"email",
														)
													}
													placeholder="buyer@company.com"
													autoComplete="off"
												/>
											</Field>
										</CustomerFieldGate>
										<CustomerFieldGate
											field="contact.socialPlatform"
											object={"company"}
											action="create"
										>
											<Field>
												<FieldLabel htmlFor={`contact-${contact.key}-social`}>
													{localizeUiText(
														language,
														"社交平台",
														"Social profile",
													)}
												</FieldLabel>
												<div data-slot="customer-create-social">
													<Select
														value={contact.socialPlatform}
														onValueChange={(value) =>
															updateContact(contact.key, {
																socialPlatform: value as SocialPlatform,
															})
														}
													>
														<SelectTrigger
															aria-label={localizeUiText(
																language,
																"社交平台",
																"Social platform",
															)}
														>
															<SelectValue />
														</SelectTrigger>
														<SelectContent>
															{SOCIAL_PLATFORMS.map((platform) => (
																<SelectItem
																	key={platform.value}
																	value={platform.value}
																>
																	{platform.label}
																</SelectItem>
															))}
														</SelectContent>
													</Select>
													<Input
														id={`contact-${contact.key}-social`}
														value={contact.socialUrl}
														onChange={(event) =>
															updateContact(contact.key, {
																socialUrl: event.target.value,
															})
														}
														placeholder="https://"
														autoComplete="off"
														inputMode="url"
													/>
												</div>
											</Field>
										</CustomerFieldGate>
										<CustomerFieldGate
											field="contact.phoneCode"
											object={"company"}
											action="create"
										>
											<Field>
												<FieldLabel htmlFor={`contact-${contact.key}-phone`}>
													{localizeUiText(
														language,
														"联系电话",
														"Contact phone",
													)}
												</FieldLabel>
												<div data-slot="customer-create-phone">
													<Select
														value={contact.phoneCode}
														onValueChange={(value) =>
															updateContact(
																contact.key,
																{ phoneCode: value },
																"phoneCode",
															)
														}
													>
														<SelectTrigger
															aria-label={localizeUiText(
																language,
																"电话区号",
																"Dialing code",
															)}
														>
															<SelectValue />
														</SelectTrigger>
														<SelectContent>
															<SelectItem value={NO_CODE}>
																{localizeUiText(language, "区号", "Code")}
															</SelectItem>
															{[...new Set([...PHONE_CODES, contact.phoneCode])]
																.filter((code) => code !== NO_CODE)
																.map((code) => (
																	<SelectItem key={code} value={code}>
																		{code}
																	</SelectItem>
																))}
														</SelectContent>
													</Select>
													<Input
														id={`contact-${contact.key}-phone`}
														type="tel"
														value={contact.phone}
														onChange={(event) =>
															updateContact(
																contact.key,
																{ phone: event.target.value },
																"phone",
															)
														}
														placeholder="555 123 4567"
														autoComplete="off"
													/>
												</div>
											</Field>
										</CustomerFieldGate>
										<div data-slot="customer-create-contact-extra">
											<button
												type="button"
												aria-expanded={Boolean(contact.detailsExpanded)}
												aria-controls={`contact-${contact.key}-details`}
												onClick={() =>
													updateContact(contact.key, {
														detailsExpanded: !contact.detailsExpanded,
													})
												}
											>
												{contact.detailsExpanded
													? localizeUiText(language, "收起", "Show less")
													: localizeUiText(
															language,
															"展开全部（选填）",
															"Show all (optional)",
														)}
												<ChevronDown aria-hidden="true" className="size-3.5" />
											</button>
											<div
												id={`contact-${contact.key}-details`}
												hidden={!contact.detailsExpanded}
											>
												<FieldGroup>
													<CustomerFieldGate
														field="contact.seniority"
														action="create"
													>
														<Field>
															<FieldLabel
																htmlFor={`contact-${contact.key}-seniority`}
															>
																{localizeUiText(language, "职级", "Seniority")}{" "}
																{fieldPolicy.required("contact.seniority") ? (
																	<span className="text-destructive">*</span>
																) : null}
															</FieldLabel>
															<Select
																value={contact.extra.seniority ?? ""}
																onValueChange={(value) =>
																	updateContact(contact.key, {
																		extra: {
																			...contact.extra,
																			seniority: value === "unset" ? "" : value,
																		},
																	})
																}
															>
																<SelectTrigger
																	id={`contact-${contact.key}-seniority`}
																>
																	<SelectValue
																		placeholder={localizeUiText(
																			language,
																			"请选择",
																			"Select",
																		)}
																	/>
																</SelectTrigger>
																<SelectContent>
																	<SelectItem value="unset">
																		{localizeUiText(
																			language,
																			"不设置",
																			"Not set",
																		)}
																	</SelectItem>
																	{CONTACT_SENIORITY_OPTIONS.map(
																		([value, en]) => (
																			<SelectItem key={value} value={value}>
																				{localizeUiText(language, value, en)}
																			</SelectItem>
																		),
																	)}
																</SelectContent>
															</Select>
														</Field>
													</CustomerFieldGate>
													{(
														[
															["title", "职位", "Job title", "text", 200],
															[
																"birthday",
																"生日",
																"Birthday",
																"date",
																undefined,
															],
														] as const
													).map(([key, zh, en, type, maxLength]) => (
														<CustomerFieldGate
															key={key}
															field={`contact.${key}`}
															action="create"
														>
															<Field>
																<FieldLabel
																	htmlFor={`contact-${contact.key}-${key}`}
																>
																	{localizeUiText(language, zh, en)}{" "}
																	{fieldPolicy.required(`contact.${key}`) ? (
																		<span className="text-destructive">*</span>
																	) : null}
																</FieldLabel>
																<Input
																	id={`contact-${contact.key}-${key}`}
																	type={type}
																	value={contact.extra[key] ?? ""}
																	maxLength={maxLength}
																	onChange={(event) =>
																		updateContact(contact.key, {
																			extra: {
																				...contact.extra,
																				[key]: event.target.value,
																			},
																		})
																	}
																/>
															</Field>
														</CustomerFieldGate>
													))}
													<CustomerFieldGate
														field="contact.gender"
														action="create"
													>
														<Field>
															<FieldLabel asChild>
																<span
																	id={`contact-${contact.key}-gender-label`}
																>
																	{localizeUiText(language, "性别", "Gender")}{" "}
																	{fieldPolicy.required("contact.gender") ? (
																		<span className="text-destructive">*</span>
																	) : null}
																</span>
															</FieldLabel>
															<RadioGroup
																aria-labelledby={`contact-${contact.key}-gender-label`}
																className="flex flex-wrap gap-x-5"
																value={contact.extra.gender || "unset"}
																onValueChange={(value) =>
																	updateContact(contact.key, {
																		extra: {
																			...contact.extra,
																			gender: value === "unset" ? "" : value,
																		},
																	})
																}
															>
																{(
																	[
																		["unset", "不设置", "Not set"],
																		["男", "男", "Male"],
																		["女", "女", "Female"],
																	] as const
																).map(([value, zh, en], index) => (
																	<label
																		key={value}
																		htmlFor={`contact-${contact.key}-gender-${index}`}
																		className="flex items-center gap-2 text-sm leading-6"
																	>
																		<RadioGroupItem
																			value={value}
																			id={`contact-${contact.key}-gender-${index}`}
																		/>
																		{localizeUiText(language, zh, en)}
																	</label>
																))}
															</RadioGroup>
														</Field>
													</CustomerFieldGate>
													<CustomerFieldGate
														field="contact.notes"
														action="create"
													>
														<Field>
															<FieldLabel
																htmlFor={`contact-${contact.key}-notes`}
															>
																{localizeUiText(
																	language,
																	"联系人备注",
																	"Contact notes",
																)}
															</FieldLabel>
															<Textarea
																id={`contact-${contact.key}-notes`}
																value={contact.extra.notes ?? ""}
																rows={3}
																maxLength={10000}
																onChange={(event) =>
																	updateContact(contact.key, {
																		extra: {
																			...contact.extra,
																			notes: event.target.value,
																		},
																	})
																}
															/>
														</Field>
													</CustomerFieldGate>
													<CustomerFieldGate
														field="contact.imageUrl"
														action="create"
													>
														<Field>
															<FieldLabel
																htmlFor={`contact-${contact.key}-image`}
															>
																{localizeUiText(
																	language,
																	"头像/名片",
																	"Photo or business card",
																)}
															</FieldLabel>
															<CustomerContactImageInput
																id={`contact-${contact.key}-image`}
																value={contact.extra.imageUrl}
																disabled={create.isPending}
																onPreparingChange={(preparingImage) =>
																	updateContact(contact.key, { preparingImage })
																}
																onChange={(imageUrl) =>
																	setContacts((current) =>
																		current.map((item) =>
																			item.key === contact.key
																				? {
																						...item,
																						extra: { ...item.extra, imageUrl },
																					}
																				: item,
																		),
																	)
																}
															/>
														</Field>
													</CustomerFieldGate>
													<RequiredBuiltinInputs
														fields={SOCIAL_PLATFORMS.filter(
															({ value }) => value !== contact.socialPlatform,
														).map(({ value }) => `${value}Url` as const)}
														prefix="contact."
														values={contact.extra}
														onChange={(key, value) =>
															updateContact(contact.key, {
																extra: { ...contact.extra, [key]: value },
															})
														}
													/>
													{(fieldPolicy.can("contact.name", "create") ||
														fieldPolicy.can("contact.lastName", "create")) && (
														<details
															open={
																fieldPolicy.required("contact.name") ||
																fieldPolicy.required("contact.lastName") ||
																(!fieldPolicy.can("contact.email", "create") &&
																	!fieldPolicy.can(
																		"contact.nickname",
																		"create",
																	))
															}
														>
															<summary className="cursor-pointer text-sm text-muted-foreground">
																{localizeUiText(
																	language,
																	"姓名与姓氏",
																	"Name and last name",
																)}
															</summary>
															<FieldGroup className="mt-3">
																{(
																	[
																		["name", "姓名", "Name"],
																		["lastName", "姓氏", "Last name"],
																	] as const
																).map(([key, zh, en]) => (
																	<CustomerFieldGate
																		key={key}
																		field={`contact.${key}`}
																		action="create"
																	>
																		<Field>
																			<FieldLabel
																				htmlFor={`contact-${contact.key}-${key}`}
																			>
																				{localizeUiText(language, zh, en)}{" "}
																				{fieldPolicy.required(
																					`contact.${key}`,
																				) ? (
																					<span className="text-destructive">
																						*
																					</span>
																				) : null}
																			</FieldLabel>
																			<Input
																				id={`contact-${contact.key}-${key}`}
																				value={
																					(key === "name"
																						? contact.name
																						: contact.extra.lastName) ?? ""
																				}
																				onChange={(event) =>
																					updateContact(
																						contact.key,
																						key === "name"
																							? { name: event.target.value }
																							: {
																									extra: {
																										...contact.extra,
																										lastName:
																											event.target.value,
																									},
																								},
																						key === "name" ? "name" : undefined,
																					)
																				}
																				maxLength={200}
																				autoComplete="off"
																			/>
																		</Field>
																	</CustomerFieldGate>
																))}
															</FieldGroup>
														</details>
													)}
													{!mailContext &&
													activeContacts.length > 1 &&
													activeContacts.includes(contact) ? (
														<label className="flex items-center gap-2 text-sm">
															<input
																type="radio"
																name="primary-contact"
																checked={primaryContact?.key === contact.key}
																onChange={() =>
																	setPrimaryContactKey(contact.key)
																}
															/>
															{localizeUiText(
																language,
																"主要联系人",
																"Primary contact",
															)}
														</label>
													) : null}
												</FieldGroup>
											</div>
										</div>
									</FieldGroup>
								</div>
							))}
							<BuiltinFieldNotice fields={missingContact} />
							<Button
								type="button"
								variant="outline"
								className="mt-3 w-full"
								disabled={contacts.length >= 20 || create.isPending}
								onClick={addContact}
							>
								{localizeUiText(language, "添加联系人", "Add contact")}
							</Button>
						</section>
					</div>
				</form>

				{saveHint ? (
					<p
						id={saveHintId}
						role="status"
						className="shrink-0 px-6 py-2 text-sm text-muted-foreground"
					>
						{saveHint}
					</p>
				) : null}
				<SheetFooter>
					{mailThreadId ? (
						<label data-slot="mail-customer-rebuild">
							{localizeUiText(language, "历史动态重建", "Rebuild history")}
							<Switch
								checked={rebuildHistory}
								onCheckedChange={setRebuildHistory}
								disabled={create.isPending}
								aria-label={localizeUiText(
									language,
									"历史动态重建",
									"Rebuild history",
								)}
							/>
						</label>
					) : null}
					<SheetClose asChild>
						<Button variant="outline" disabled={create.isPending}>
							{t("common.cancel")}
						</Button>
					</SheetClose>
					<Button
						type="button"
						variant="outline"
						disabled={blocked}
						aria-describedby={saveHint ? saveHintId : undefined}
						onClick={() => {
							continueAfterCreate.current = true;
							submit();
						}}
					>
						{localizeUiText(
							language,
							"确定并继续新建",
							"Create and add another",
						)}
					</Button>
					<Button
						type="submit"
						form={formId}
						disabled={blocked}
						aria-describedby={saveHint ? saveHintId : undefined}
					>
						{create.isPending ? <Spinner /> : null}
						{localizeUiText(language, "确定", "Create")}
					</Button>
				</SheetFooter>
			</SheetContent>
		</Sheet>
	);
}
