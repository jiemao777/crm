"use client";

import { canReadAllCustomerPool, grantScopes } from "@crm/db/access-policy";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { customerTimeZone } from "@crm/db/customer-time-zone";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { CustomerTagList } from "@crm/ui/components/customer-tag";
import {
	CustomerDetailLayout,
	CustomerSummary,
} from "@crm/ui/components/customer-workspace";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@crm/ui/components/tabs";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { CustomerCompanyCard } from "@/components/crm/customer-company-card";
import { CustomerComposeButton } from "@/components/crm/customer-compose-button";
import { CustomerDocuments } from "@/components/crm/customer-documents";
import { CustomerPoolClaim } from "@/components/crm/customer-pool-claim";
import { CustomerPoolProfileEdit } from "@/components/crm/customer-pool-profile-edit";
import { CustomerTips } from "@/components/crm/customer-tips";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { buyerLocalTime } from "@/lib/timezones";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { workspaceUrl } from "@/lib/workspace-url";
import { CustomerPoolContacts } from "./customer-pool-contacts";
import { CustomerPoolFollowups } from "./customer-pool-followups";
import { CustomerPoolImportedMail } from "./customer-pool-imported-mail";
import { CustomerPoolMail } from "./customer-pool-mail";
import { CustomerPoolTimeline } from "./customer-pool-timeline";

export function CustomerPoolDetail({
	companyId,
	workspaceSlug,
}: {
	companyId: string;
	workspaceSlug: string;
}) {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const permission = access.permission;
	const read = canReadAllCustomerPool(permission);
	const { queryKey, queryFn } = trpc.customerPool.byId.queryOptions({
		companyId,
	});
	const query = useQuery({
		queryKey: [
			...queryKey,
			{
				userId: permission?.userId,
				enabled: permission?.enabled,
				policyVersion: permission?.policyVersion,
				memberVersion: permission?.memberVersion,
				systemRole: permission?.systemRole,
				grants: permission?.grants,
			},
		],
		queryFn: (context) => {
			if (typeof queryFn !== "function")
				throw new Error("Customer profile query is unavailable");
			return queryFn({ ...context, queryKey });
		},
		enabled: read,
		staleTime: 0,
	});
	if (access.pending)
		return (
			<p>
				{zh ? localizeUiText(language, "正在读取权限") : "Loading permissions"}
			</p>
		);
	if (!read)
		return (
			<Alert>
				<AlertDescription>
					{zh
						? localizeUiText(language, "当前角色没有读取全部公海客户的权限")
						: "Your role cannot read all public-pool customers"}
				</AlertDescription>
			</Alert>
		);
	if (query.error)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					该公海客户不存在，或已经移出公海。
					<Button variant="outline" onClick={() => void query.refetch()}>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</AlertDescription>
			</Alert>
		);
	if (!query.data)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取客户资料")
					: "Loading customer profile"}
			</p>
		);
	const customer = query.data;
	const date = (value: string | null) =>
		value ? new Date(value).toLocaleString(localeFor(language)) : "—";
	const methods = {
		MANUAL: zh ? localizeUiText(language, "手动移入") : "Manual release",
		RULE: zh ? localizeUiText(language, "移入公海规则") : "Public-pool rule",
		WORKFLOW: zh ? localizeUiText(language, "工作流") : "Workflow",
		CUSTOMER_CONNECT: zh
			? localizeUiText(language, "客户通规则移入")
			: "Customer Connect rule",
	};
	const localZone = customerTimeZone(customer);
	const localTime = localZone
		? `${buyerLocalTime(localZone.timeZone, localeFor(language))}${localZone.inferred ? (zh ? localizeUiText(language, "（按国家推算）") : " (estimated from country)") : ""}`
		: zh
			? localizeUiText(language, "未设置")
			: "Not set";
	const fields = [
		[
			zh ? localizeUiText(language, "客户编号") : "Customer number",
			customer.customerNumber,
		],
		[zh ? localizeUiText(language, "当地时间") : "Local time", localTime],
		[zh ? localizeUiText(language, "国家地区") : "Country", customer.country],
		[zh ? localizeUiText(language, "城市") : "City", customer.city],
		[zh ? localizeUiText(language, "行业") : "Industry", customer.industry],
		[zh ? localizeUiText(language, "网站") : "Website", customer.website],
		[
			zh ? localizeUiText(language, "客户阶段") : "Stage",
			customer.customerStage?.name,
		],
		[
			zh ? localizeUiText(language, "客户类型") : "Business type",
			customer.businessType?.name,
		],
		[
			zh ? localizeUiText(language, "客户分组") : "Groups",
			customer.groups.map((group) => group.name).join("、"),
		],
		[
			zh ? localizeUiText(language, "客户星级") : "Rating",
			customer.customerStarRating === null
				? null
				: `${customer.customerStarRating} / 5`,
		],
		[
			zh ? localizeUiText(language, "客户来源") : "Source",
			[customer.leadSource, ...(customer.additionalLeadSources ?? [])]
				.filter(Boolean)
				.join("、") || null,
		],
		[
			zh ? localizeUiText(language, "原跟进人") : "Previous owner",
			customer.previousOwner?.name,
		],
		[
			zh ? localizeUiText(language, "最近联系时间") : "Last contact",
			date(customer.lastContactAt),
		],
		[
			zh ? localizeUiText(language, "最近跟进时间") : "Last follow-up",
			date(customer.lastFollowupAt),
		],
		[
			zh ? localizeUiText(language, "移入公海时间") : "Released at",
			customer.poolDateUnknown
				? localizeUiText(
						language,
						"原站未提供；系统日期为迁入时间",
						"Unknown in source; system date records migration",
					)
				: date(customer.poolEnteredAt),
		],
		[
			zh ? localizeUiText(language, "移入公海方式") : "Entry method",
			customer.poolEntryMethod ? methods[customer.poolEntryMethod] : null,
		],
		[
			zh ? localizeUiText(language, "移入原因") : "Release reason",
			customer.releaseReason,
		],
		[
			zh ? localizeUiText(language, "已记录移入次数") : "Recorded releases",
			String(customer.recordedReleaseCount),
		],
		[
			zh ? localizeUiText(language, "最近领取时间") : "Last claimed at",
			date(customer.lastClaimAt),
		],
		[
			zh ? localizeUiText(language, "创建时间") : "Created at",
			date(customer.createdAt),
		],
		[
			zh ? localizeUiText(language, "客户描述") : "Description",
			customer.description,
		],
	];
	return (
		<>
			<CustomerPoolClaim
				key={`${companyId}:${customer.poolVersion}`}
				companyId={companyId}
				version={customer.poolVersion}
				workspaceSlug={workspaceSlug}
				allowed={
					!!permission &&
					((!permission.enabled &&
						(permission.systemRole === "owner" ||
							permission.systemRole === "admin")) ||
						(read &&
							grantScopes(permission.grants, "customer_pool", "claim").includes(
								"all",
							)))
				}
			/>
			<CustomerPoolCompose key={companyId} companyId={companyId} />
			<CustomerPoolProfileEdit
				key={`${companyId}:${customer.updatedAt}`}
				customer={customer}
			/>
			<Button asChild variant="outline">
				<Link href={workspaceUrl(workspaceSlug, "/companies/public")}>
					{zh
						? localizeUiText(language, "返回公海客户")
						: "Back to public pool"}
				</Link>
			</Button>
			<Card>
				<CardHeader>
					<CardTitle>{customer.name}</CardTitle>
					<p>
						{zh ? localizeUiText(language, "客户编号") : "Customer number"}：
						{customer.customerNumber || "—"}
					</p>
					<p>
						{zh ? localizeUiText(language, "当地时间") : "Local time"}：
						{localTime}
					</p>
				</CardHeader>
				<CardContent>
					<Badge variant="secondary">
						{zh ? localizeUiText(language, "公海客户") : "Public-pool customer"}
					</Badge>
					<p>
						{[
							customer.country,
							customer.customerStage?.name,
							customer.businessType?.name,
						]
							.filter(Boolean)
							.join(" · ")}
					</p>
					{customer.tags.length ? (
						<CustomerTagList tags={customer.tags} />
					) : null}
				</CardContent>
			</Card>
			<CustomerDetailLayout
				surface="page"
				summaryLabel={
					zh
						? localizeUiText(language, "客户摘要与联系人")
						: "Customer summary and contacts"
				}
				sidebar={
					<>
						<CustomerSummary
							title={
								zh ? localizeUiText(language, "客户摘要") : "Customer summary"
							}
							fields={[
								{
									label: zh
										? localizeUiText(language, "原跟进人")
										: "Previous owner",
									value: customer.previousOwner?.name,
								},
								{
									label: zh ? localizeUiText(language, "客户分组") : "Groups",
									value:
										customer.groups.map((group) => group.name).join("、") ||
										"—",
								},
								{
									label: zh ? localizeUiText(language, "客户星级") : "Rating",
									value:
										customer.customerStarRating === null
											? "—"
											: `${customer.customerStarRating} / 5`,
								},
							]}
						/>
						<CustomerPoolContacts
							key={companyId}
							companyId={companyId}
							compact
						/>
					</>
				}
			>
				<Tabs key={companyId} defaultValue="activity">
					<TabsList
						variant="line"
						scrollable
						aria-label={
							zh
								? localizeUiText(language, "公海客户详情")
								: "Public customer details"
						}
					>
						<TabsTrigger value="activity">
							{zh ? localizeUiText(language, "动态") : "Activity"}
						</TabsTrigger>
						<TabsTrigger value="profile">
							{zh ? localizeUiText(language, "资料") : "Profile"}
						</TabsTrigger>
						<TabsTrigger value="documents">
							{zh ? localizeUiText(language, "文档") : "Documents"}
						</TabsTrigger>
						<TabsTrigger value="tips">Tips</TabsTrigger>
						<TabsTrigger value="history">
							{zh ? localizeUiText(language, "操作历史") : "History"}
						</TabsTrigger>
					</TabsList>
					<TabsContent value="activity">
						<CustomerPoolImportedMail key={companyId} companyId={companyId} />
						<CustomerPoolFollowups key={companyId} companyId={companyId} />
						<CustomerPoolMail key={companyId} companyId={companyId} />
						{permission?.enabled &&
						!grantScopes(permission.grants, "followup", "read").includes(
							"all",
						) &&
						!grantScopes(permission.grants, "mail", "read").length ? (
							<Alert>
								<AlertDescription>
									{zh
										? localizeUiText(
												language,
												"当前角色没有读取跟进或邮件动态的权限",
											)
										: "Your role cannot read follow-ups or mail activity"}
								</AlertDescription>
							</Alert>
						) : null}
					</TabsContent>
					<TabsContent value="profile">
						<Card>
							<CardHeader>
								<CardTitle>
									{zh
										? localizeUiText(language, "客户资料")
										: "Customer profile"}
								</CardTitle>
							</CardHeader>
							<CardContent>
								<FieldGroup>
									{fields.map(([label, value]) => (
										<Field key={label}>
											<FieldLabel>{label}</FieldLabel>
											<FieldDescription>{value || "—"}</FieldDescription>
										</Field>
									))}
								</FieldGroup>
							</CardContent>
						</Card>
					</TabsContent>
					<TabsContent value="documents">
						<CustomerDocuments companyId={companyId} publicPool />
					</TabsContent>
					<TabsContent value="tips">
						<CustomerCompanyCard company={customer} />
						<CustomerTips companyId={companyId} publicPool />
					</TabsContent>
					<TabsContent value="history">
						<CustomerPoolTimeline companyId={companyId} />
					</TabsContent>
				</Tabs>
			</CustomerDetailLayout>
		</>
	);
}

function CustomerPoolCompose({ companyId }: { companyId: string }) {
	const trpc = useTRPC();
	const contacts = useQuery(
		trpc.customerPool.composeRecipient.queryOptions({
			companyId,
		}),
	);
	const rows = contacts.data ? [contacts.data] : [];
	return (
		<CustomerComposeButton
			recipients={rows.map((contact) => ({
				primary: true,
				email: contact.email,
				name: contactDisplayName(contact) || null,
			}))}
		/>
	);
}
