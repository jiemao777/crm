"use client";

import {
	logisticsKindLabel,
	supplierBusinessCategoryLabel,
} from "@crm/db/partner-field-options";
import { Button } from "@crm/ui/components/button";
import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

const copy: Record<string, [string, string]> = {
	待审核: ["待審核", "Pending"],
	已通过: ["已通過", "Approved"],
	已驳回: ["已駁回", "Rejected"],
	档案审核: ["檔案審核", "Record approvals"],
	我的档案申请: ["我的檔案申請", "My submissions"],
	修改档案: ["修改檔案", "Edit record"],
	新建档案: ["新建檔案", "Create record"],
	通过: ["通過", "Approve"],
	驳回: ["駁回", "Reject"],
	上一页: ["上一頁", "Previous"],
	下一页: ["下一頁", "Next"],
	暂无申请: ["暫無申請", "No submissions"],
	"审核通过，变更已生效": ["審核通過，變更已生效", "Approved and applied"],
	已驳回申请: ["已駁回申請", "Submission rejected"],
	审核失败: ["審核失敗", "Review failed"],
	删除供应商: ["刪除供應商", "Delete supplier"],
	删除物流商: ["刪除物流商", "Delete logistics provider"],
	联系人变更: ["聯絡人變更", "Update contact"],
	删除联系人: ["刪除聯絡人", "Delete contact"],
	银行账户变更: ["銀行帳戶變更", "Update bank account"],
	删除银行账户: ["刪除銀行帳戶", "Delete bank account"],
	新增报价: ["新增報價", "Add quote"],
	是: ["是", "Yes"],
	否: ["否", "No"],
	待接洽: ["待接洽", "Lead"],
	洽谈中: ["洽談中", "In discussion"],
	已合作: ["已合作", "Active partner"],
	已归档: ["已歸檔", "Archived"],
};
const statusLabels = {
	pending: "待审核",
	approved: "已通过",
	rejected: "已驳回",
} as const;
const operations: Record<string, string> = {
	"supplier.remove": "删除供应商",
	"logistics.remove": "删除物流商",
	"contact.save": "联系人变更",
	"contact.remove": "删除联系人",
	"logistics.bank.save": "银行账户变更",
	"logistics.bank.remove": "删除银行账户",
	"bank.save": "银行账户变更",
	"bank.remove": "删除银行账户",
	"quote.add": "新增报价",
};
const fields: Record<string, string> = {
	code: "编号",
	name: "名称",
	shortName: "简称",
	businessCategory: "业务类别",
	legalName: "法定名称",
	countryCode: "国家/地区",
	province: "省份",
	city: "城市",
	address: "地址",
	website: "网站",
	email: "邮箱",
	phone: "电话",
	whatsapp: "WhatsApp",
	status: "合作状态",
	defaultCurrency: "默认币种",
	paymentTerms: "付款条件",
	paymentNetDays: "账期天数",
	incoterm: "贸易术语",
	productScope: "经营产品",
	notes: "备注",
	englishName: "英文名称",
	kind: "类型",
	contactPerson: "联系人",
	fax: "传真",
	postcode: "邮编",
	taxNumber: "税号",
	advantages: "优势",
	settlementCurrency: "结算币种",
	active: "启用",
	department: "部门",
	position: "职务",
	mobile: "手机",
	wechat: "微信",
	isPrimary: "主要联系人",
	contactName: "主联系人名字",
	contactPhone: "主联系人电话",
	contactMobile: "主联系人手机",
	contactWechat: "主联系人微信",
	contactIsPrimary: "是否主联系人",
	bankNotes: "银行备注",
	salespersonId: "负责业务员",
	accountName: "账户名",
	branch: "开户支行",
	bankName: "开户银行",
	bankNameEn: "银行英文名称",
	holder: "账户名",
	number: "银行账号",
	bankAddress: "银行地址",
	bankPhone: "银行电话",
	swiftCode: "SWIFT",
	isDefault: "默认账户",
	productId: "产品编号",
	supplierProductName: "供应商产品名",
	supplierSku: "供应商货号",
	currency: "币种",
	unitPrice: "单价",
	priceUnit: "单位",
	moq: "起订量",
	quoteDate: "报价日期",
	validUntil: "有效期",
};
function valueLabel(key: string, value: string, t: (label: string) => string) {
	if (!value) return "—";
	if (key === "kind") return logisticsKindLabel(value);
	if (key === "businessCategory") return supplierBusinessCategoryLabel(value);
	if (["active", "isPrimary", "isDefault"].includes(key))
		return t(value === "true" ? "是" : "否");
	if (key === "status")
		return t(
			(
				{
					lead: "线索",
					intent: "洽谈中",
					deal: "已合作",
					archived: "已归档",
				} as Record<string, string>
			)[value] ?? value,
		);
	return value;
}

export function PartnerReviewList({
	kind,
}: {
	kind: "supplier" | "logistics";
}) {
	const { language } = useLanguage();
	const t = (text: string, english?: string) => {
		const translated = copy[text];
		if (translated)
			return language === "en"
				? translated[1]
				: language === "zh-Hant"
					? translated[0]
					: text;
		return localizeUiText(language, text, english);
	};
	const trpc = useTRPC();
	const client = useQueryClient();
	const [status, setStatus] = useState<keyof typeof statusLabels>("pending");
	const [page, setPage] = useState(1);
	const list = useQuery({
		...trpc.partnerReviews.list.queryOptions({ kind, status, page }),
		placeholderData: keepPreviousData,
		refetchInterval: (query) =>
			query.state.data?.enabled && status === "pending" ? 30000 : false,
	});
	const decision = useMutation(trpc.partnerReviews.decide.mutationOptions());
	if (!list.data?.enabled)
		return list.isError ? <p role="alert">{list.error.message}</p> : null;
	async function decide(id: string, outcome: "approved" | "rejected") {
		try {
			await decision.mutateAsync({ id, decision: outcome });
			await Promise.all([
				client.invalidateQueries(trpc.partnerReviews.list.queryFilter()),
				client.invalidateQueries(
					kind === "supplier"
						? trpc.suppliers.pathFilter()
						: trpc.shipments.pathFilter(),
				),
				client.invalidateQueries(trpc.purchaseOrders.options.queryFilter()),
				client.invalidateQueries(trpc.paymentRequests.options.queryFilter()),
				client.invalidateQueries(trpc.shipments.options.queryFilter()),
			]);
			setPage(1);
			toast.success(
				t(outcome === "approved" ? "审核通过，变更已生效" : "已驳回申请"),
			);
		} catch (error) {
			toast.error(error instanceof Error ? error.message : t("审核失败"));
		}
	}
	return (
		<details className="rounded-lg border bg-card px-4 py-3">
			<summary className="cursor-pointer font-medium">
				{t(list.data.reviewer ? "档案审核" : "我的档案申请")} ·{" "}
				{t(statusLabels[status])} {list.data.total}
			</summary>
			<div className="mt-3 flex flex-wrap gap-2">
				{(Object.keys(statusLabels) as (keyof typeof statusLabels)[]).map(
					(key) => (
						<Button
							key={key}
							variant={status === key ? "default" : "outline"}
							size="sm"
							aria-pressed={status === key}
							onClick={() => {
								setStatus(key);
								setPage(1);
							}}
						>
							{t(statusLabels[key])}
						</Button>
					),
				)}
			</div>
			{!list.data.rows.length && (
				<p className="py-3 text-sm text-muted-foreground">{t("暂无申请")}</p>
			)}
			{list.data.rows.map((row) => (
				<details key={row.id} className="mt-3 border-t pt-2">
					<summary className="cursor-pointer text-sm">
						{row.label} ·{" "}
						{t(
							operations[row.operation] ??
								(row.editing ? "修改档案" : "新建档案"),
						)}{" "}
						· {row.applicant}
					</summary>
					<dl className="my-3 grid gap-1 text-sm">
						{row.details.map((field) => (
							<div key={field.key} className="flex flex-wrap gap-2">
								<dt className="text-muted-foreground">
									{t(
										fields[field.key] ?? field.key,
										field.key
											.replace(/([A-Z])/g, " $1")
											.replace(/^./, (c) => c.toUpperCase()),
									)}
								</dt>
								<dd className="whitespace-pre-wrap break-all">
									{field.before && (
										<>{valueLabel(field.key, field.before, t)} → </>
									)}
									{valueLabel(field.key, field.after, t)}
								</dd>
							</div>
						))}
					</dl>
					{row.attachment && (
						<a
							href={
								"/api/partner-attachments/" +
								encodeURIComponent(row.attachment.id)
							}
							download
						>
							下载附件 · {row.attachment.name}
						</a>
					)}
					{row.canDecide && (
						<div className="flex gap-2">
							<Button
								size="sm"
								disabled={decision.isPending || list.isPlaceholderData}
								onClick={() => void decide(row.id, "approved")}
							>
								{t("通过")}
							</Button>
							<Button
								size="sm"
								variant="outline"
								disabled={decision.isPending || list.isPlaceholderData}
								onClick={() => void decide(row.id, "rejected")}
							>
								{t("驳回")}
							</Button>
						</div>
					)}
				</details>
			))}
			{list.data.total > 10 && (
				<div className="mt-3 flex items-center gap-2">
					<Button
						size="sm"
						variant="outline"
						disabled={page === 1}
						onClick={() => setPage(page - 1)}
					>
						{t("上一页")}
					</Button>
					{page} / {Math.ceil(list.data.total / 10)}
					<Button
						size="sm"
						variant="outline"
						disabled={page * 10 >= list.data.total}
						onClick={() => setPage(page + 1)}
					>
						{t("下一页")}
					</Button>
				</div>
			)}
		</details>
	);
}
