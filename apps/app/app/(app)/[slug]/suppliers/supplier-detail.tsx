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
} from "@crm/ui/components/alert-dialog";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { ListEmpty } from "@crm/ui/components/list-workspace";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@crm/ui/components/tabs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import {
	AttachmentPreview,
	type AttachmentPreviewItem,
} from "@/components/attachment-preview";
import { useTRPC, useTRPCClient } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { SupplierCreator } from "./supplier-creator";
import {
	type RecordField,
	RecordFields,
	RecordSheet,
	recordValues,
	type SupplierDetailRow,
	SupplierEditor,
	supplierStatusLabel,
} from "./supplier-form";
import { SupplierQuoteEditor, SupplierQuotes } from "./supplier-quotes";

type Contact = SupplierDetailRow["contacts"][number];
type Bank = SupplierDetailRow["accounts"][number];
type Editor =
	| { kind: "profile" | "quote" }
	| { kind: "contact"; row?: Contact }
	| { kind: "bank"; row?: Bank };
type Deletion = { name: string; run: () => Promise<void> };

function SupplierDocumentRow({
	document,
	supplierId,
	canDownload,
	previewItems,
	index,
}: {
	document: SupplierDetailRow["documents"][number];
	supplierId: string;
	canDownload: boolean;
	previewItems: readonly AttachmentPreviewItem[];
	index: number;
}) {
	const label = document.title || document.name;
	const url = `/api/supplier-documents/${encodeURIComponent(supplierId)}/${encodeURIComponent(document.id)}`;
	return (
		<SimpleTableRow>
			<TableCell>
				{canDownload ? (
					<AttachmentPreview
						label={label}
						filename={document.name}
						mimeType={document.mimeType}
						url={url}
						items={previewItems}
						initialIndex={index}
					/>
				) : (
					label
				)}
			</TableCell>
			<TableCell>
				{document.documentType === "business_license" ? "营业执照" : "其他附件"}
			</TableCell>
			<TableCell>
				{canDownload ? (
					<Button variant="outline" size="sm" asChild>
						<a href={url} download={document.name}>
							下载附件
						</a>
					</Button>
				) : (
					"—"
				)}
			</TableCell>
		</SimpleTableRow>
	);
}

const contactFields = [
	["name", "姓名", "text", true],
	["position", "职务"],
	["department", "部门"],
	["email", "邮箱"],
	["phone", "电话"],
	["mobile", "手机"],
	["whatsapp", "WhatsApp"],
	["fax", "传真"],
	["isPrimary", "主要联系人", "checkbox"],
	["notes", "备注", "textarea"],
] as const satisfies readonly RecordField[];
const bankFields = [
	["bankName", "开户银行", "text", true],
	["bankNameEn", "开户银行英文名称"],
	["holder", "账户名"],
	["number", "银行账号"],
	["bankAddress", "银行地址"],
	["bankPhone", "银行电话"],
	["swiftCode", "银行识别代码"],
	["isDefault", "默认账户", "checkbox"],
	["notes", "备注", "textarea"],
] as const satisfies readonly RecordField[];

function Details({
	rows,
}: {
	rows: readonly (readonly [string, ReactNode])[];
}) {
	return (
		<dl className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
			{rows.map(([label, value]) => (
				<div key={label} className="min-w-0">
					<dt className="text-sm text-muted-foreground">{label}</dt>
					<dd className="whitespace-pre-wrap break-words">{value ?? "—"}</dd>
				</div>
			))}
		</dl>
	);
}

function BankNumber({
	supplierId,
	row,
	canReveal,
}: {
	supplierId: string;
	row: Bank;
	canReveal: boolean;
}) {
	const client = useTRPCClient();
	const [revealed, setRevealed] = useState<string | null>(null);
	const [pending, setPending] = useState(false);
	return (
		<div className="flex flex-wrap items-center gap-2">
			<span>{canReveal ? (revealed ?? row.number) : row.number}</span>
			{canReveal ? (
				<Button
					variant="outline"
					size="sm"
					disabled={pending}
					onClick={async () => {
						if (revealed) {
							setRevealed(null);
							return;
						}
						setPending(true);
						try {
							setRevealed(
								(
									await client.suppliers.bankNumber.query({
										supplierId,
										id: row.id,
									})
								).number,
							);
						} catch {
							toast.error("无法查看完整银行账号");
						} finally {
							setPending(false);
						}
					}}
				>
					{revealed ? "隐藏账号" : "查看完整账号"}
				</Button>
			) : null}
		</div>
	);
}

export function SupplierDetail({ id }: { id: string }) {
	const trpc = useTRPC();
	const client = useTRPCClient();
	const queryClient = useQueryClient();
	const access = useAccess();
	const router = useRouter();
	const url = useWorkspaceUrl();
	const [editor, setEditor] = useState<Editor | null>(null);
	const [deletion, setDeletion] = useState<Deletion | null>(null);
	const [deleting, setDeleting] = useState(false);
	const canRead = access.can("supplier", "read");
	const query = useQuery({
		...trpc.suppliers.detail.queryOptions({ id }),
		enabled: canRead,
	});
	const close = () => setEditor(null);
	const refreshed = async (message: string, result: object) => {
		await Promise.all([
			queryClient.invalidateQueries(trpc.suppliers.detail.queryFilter({ id })),
			queryClient.invalidateQueries(trpc.suppliers.list.queryFilter()),
			queryClient.invalidateQueries(trpc.suppliers.comparisons.queryFilter()),
			queryClient.invalidateQueries(trpc.suppliers.quoteHistory.queryFilter()),
		]);
		await queryClient.invalidateQueries(trpc.partnerReviews.list.queryFilter());
		toast.success("reviewPending" in result ? "已提交档案审核" : message);
	};
	if (!canRead)
		return (
			<Alert>
				<AlertDescription>{access.reason}</AlertDescription>
			</Alert>
		);
	if (query.isPending) return <p role="status">正在加载供应商详情…</p>;
	if (query.isError)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					{query.error.message}{" "}
					<Button variant="link" onClick={() => void query.refetch()}>
						重试
					</Button>
				</AlertDescription>
			</Alert>
		);
	const supplier = query.data;
	const current = !supplier.legacySource && supplier.canSubmitChanges !== false;
	const canBank = access.can("supplier_bank_account", "read");
	const canContact = access.can("supplier_contact", "read");
	const canQuotes = access.can("supplier_quote", "read");
	const canDocuments = access.can("supplier_document", "read");
	return (
		<div className="flex min-w-0 flex-col gap-4">
			<Card variant="workspace">
				<CardHeader className="flex flex-wrap items-center justify-between gap-2">
					<div className="flex flex-wrap items-center gap-2">
						<CardTitle>
							<h2>{supplier.name}</h2>
						</CardTitle>
						<Badge variant="outline">
							{supplierStatusLabel(supplier.status)}
						</Badge>
						{supplier.legacySource ? (
							<Badge variant="secondary">孚盟历史 · 只读</Badge>
						) : null}
					</div>
					<div className="flex flex-wrap gap-2">
						{current && access.can("supplier", "update") ? (
							<Button
								variant="outline"
								onClick={() => setEditor({ kind: "profile" })}
							>
								编辑供应商
							</Button>
						) : null}
						{current && access.can("supplier", "delete") ? (
							<Button
								variant="outline"
								onClick={() =>
									setDeletion({
										name: supplier.name,
										run: async () => {
											const result = await client.suppliers.remove.mutate({
												id,
												version: supplier.version,
											});
											await queryClient.invalidateQueries(
												trpc.suppliers.list.queryFilter(),
											);
											await queryClient.invalidateQueries(
												trpc.partnerReviews.list.queryFilter(),
											);
											toast.success(
												"reviewPending" in result
													? "已提交档案审核"
													: "供应商已删除",
											);
											router.push(url("/suppliers"));
										},
									})
								}
							>
								删除供应商
							</Button>
						) : null}
					</div>
				</CardHeader>
				<CardContent>
					<Details
						rows={[
							["供应商编号", supplier.code],
							[
								"录入人",
								<SupplierCreator key="creator" creator={supplier.creator} />,
							],
							["简称", supplier.shortName],
							["优势", supplier.advantages],
							["负责业务员", supplier.salesperson?.name ?? "未指派"],
							["法定名称", supplier.legalName],
							[
								"国家或地区",
								[supplier.countryCode, supplier.province, supplier.city]
									.filter(Boolean)
									.join(" / ") || null,
							],
							["电话", supplier.phone],
							["邮箱", supplier.email],
							["地址", supplier.address],
							["网站", supplier.website],
							["WhatsApp", supplier.whatsapp],
							["结算币种", supplier.defaultCurrency],
							["付款条款", supplier.paymentTerms],
							["账期天数", supplier.paymentNetDays],
							["贸易术语", supplier.incoterm],
							["产品范围", supplier.productScope],
							["备注", supplier.notes],
						]}
					/>
				</CardContent>
			</Card>
			{canContact || canBank || canQuotes || canDocuments ? (
				<Card>
					<CardContent>
						<Tabs
							defaultValue={
								canContact
									? "contacts"
									: canBank
										? "bank"
										: canQuotes
											? "quotes"
											: "documents"
							}
						>
							<TabsList>
								{canContact ? (
									<TabsTrigger value="contacts">联系人</TabsTrigger>
								) : null}
								{canBank ? (
									<TabsTrigger value="bank">银行账户</TabsTrigger>
								) : null}
								{canQuotes ? (
									<TabsTrigger value="quotes">供应商报价</TabsTrigger>
								) : null}
								{canDocuments ? (
									<TabsTrigger value="documents">附件</TabsTrigger>
								) : null}
							</TabsList>
							{canContact ? (
								<TabsContent value="contacts" className="flex flex-col gap-3">
									{current && access.can("supplier_contact", "create") ? (
										<div>
											<Button onClick={() => setEditor({ kind: "contact" })}>
												新增联系人
											</Button>
										</div>
									) : null}
									{supplier.contacts.length === 0 ? (
										<ListEmpty title="暂无联系人" />
									) : (
										supplier.contacts.map((row) => (
											<Card key={row.id}>
												<CardHeader className="flex flex-wrap items-center justify-between gap-2">
													<CardTitle>
														<h3>
															{row.name}
															{row.isPrimary ? " · 主要联系人" : ""}
														</h3>
													</CardTitle>
													{current && !row.legacySource ? (
														<div className="flex gap-2">
															{access.can("supplier_contact", "update") ? (
																<Button
																	variant="outline"
																	onClick={() =>
																		setEditor({ kind: "contact", row })
																	}
																>
																	编辑联系人
																</Button>
															) : null}
															{access.can("supplier_contact", "delete") ? (
																<Button
																	variant="outline"
																	onClick={() =>
																		setDeletion({
																			name: row.name,
																			run: async () => {
																				const result =
																					await client.suppliers.removeContact.mutate(
																						{
																							id: row.id,
																							supplierId: id,
																							version: row.version,
																						},
																					);
																				await refreshed("联系人已删除", result);
																			},
																		})
																	}
																>
																	删除联系人
																</Button>
															) : null}
														</div>
													) : null}
												</CardHeader>
												<CardContent>
													<Details
														rows={[
															["职务", row.position],
															["部门", row.department],
															["邮箱", row.email],
															["电话", row.phone],
															["手机", row.mobile],
															["WhatsApp", row.whatsapp],
															["传真", row.fax],
															["备注", row.notes],
														]}
													/>
												</CardContent>
											</Card>
										))
									)}
								</TabsContent>
							) : null}
							{canBank ? (
								<TabsContent value="bank" className="flex flex-col gap-3">
									{current && access.can("supplier_bank_account", "create") ? (
										<div>
											<Button onClick={() => setEditor({ kind: "bank" })}>
												新增银行账户
											</Button>
										</div>
									) : null}
									{supplier.accounts.length === 0 ? (
										<ListEmpty title="暂无银行账户" />
									) : (
										supplier.accounts.map((row) => (
											<Card key={row.id}>
												<CardHeader className="flex flex-wrap items-center justify-between gap-2">
													<CardTitle>
														<h3>
															{row.bankName}
															{row.isDefault ? " · 默认账户" : ""}
														</h3>
													</CardTitle>
													{current && !row.legacySource ? (
														<div className="flex gap-2">
															{access.can("supplier_bank_account", "update") ? (
																<Button
																	variant="outline"
																	onClick={() =>
																		setEditor({ kind: "bank", row })
																	}
																>
																	编辑银行账户
																</Button>
															) : null}
															{access.can("supplier_bank_account", "delete") ? (
																<Button
																	variant="outline"
																	onClick={() =>
																		setDeletion({
																			name: row.bankName,
																			run: async () => {
																				const result =
																					await client.suppliers.removeBank.mutate(
																						{
																							id: row.id,
																							supplierId: id,
																							version: row.version,
																						},
																					);
																				await refreshed(
																					"银行账户已删除",
																					result,
																				);
																			},
																		})
																	}
																>
																	删除银行账户
																</Button>
															) : null}
														</div>
													) : null}
												</CardHeader>
												<CardContent>
													<Details
														rows={[
															[
																"银行账号",
																<BankNumber
																	key={row.version}
																	supplierId={id}
																	row={row}
																	canReveal={access.can(
																		"supplier_bank_account",
																		"manage",
																	)}
																/>,
															],
															["账户名", row.holder],
															["开户银行英文名称", row.bankNameEn],
															["银行识别代码", row.swiftCode],
															["银行地址", row.bankAddress],
															["银行电话", row.bankPhone],
															["备注", row.notes],
														]}
													/>
												</CardContent>
											</Card>
										))
									)}
								</TabsContent>
							) : null}
							{canQuotes ? (
								<TabsContent value="quotes" className="flex flex-col gap-3">
									{current &&
									access.can("supplier_quote", "create") &&
									access.can("product", "read") ? (
										<div>
											<Button onClick={() => setEditor({ kind: "quote" })}>
												新增报价
											</Button>
										</div>
									) : null}
									<SupplierQuotes supplier={supplier} />
								</TabsContent>
							) : null}
							{canDocuments ? (
								<TabsContent value="documents">
									{supplier.documents.length === 0 ? (
										<ListEmpty title="暂无附件" />
									) : (
										<SimpleTable
											columns={[
												{ header: "附件名称" },
												{ header: "类型" },
												{ header: "操作" },
											]}
										>
										{(() => {
											const previewItems: AttachmentPreviewItem[] =
												supplier.documents.map((item) => ({
													label: item.title || item.name,
													pdfSource: { kind: "supplierDocument", documentId: item.id },
													filename: item.name,
													mimeType: item.mimeType,
													url: `/api/supplier-documents/${encodeURIComponent(id)}/${encodeURIComponent(item.id)}`,
												}));
											return supplier.documents.map((row, index) => (
												<SupplierDocumentRow
													key={row.id}
													document={row}
													supplierId={id}
													canDownload={access.can(
														"supplier_document",
														"download",
													)}
													previewItems={previewItems}
													index={index}
												/>
											));
										})()}
										</SimpleTable>
									)}
								</TabsContent>
							) : null}
						</Tabs>
					</CardContent>
				</Card>
			) : null}
			{editor?.kind === "profile" ? (
				<SupplierEditor
					row={supplier}
					cancel={close}
					save={async (input) => {
						const result = await client.suppliers.save.mutate(input);
						await refreshed("供应商已更新", result);
					}}
				/>
			) : null}
			{editor?.kind === "contact" ? (
				<RecordSheet
					title={editor.row ? "编辑联系人" : "新增联系人"}
					cancel={close}
					save={async (data) => {
						const result = await client.suppliers.saveContact.mutate({
							...recordValues(
								data,
								contactFields.map(([key]) => key),
							),
							id: editor.row?.id,
							version: editor.row?.version,
							supplierId: id,
							isPrimary: data.has("isPrimary"),
						});
						await refreshed("联系人已保存", result);
					}}
				>
					<RecordFields fields={contactFields} values={editor.row} />
				</RecordSheet>
			) : null}
			{editor?.kind === "bank" ? (
				<RecordSheet
					title={editor.row ? "编辑银行账户" : "新增银行账户"}
					cancel={close}
					save={async (data) => {
						const result = await client.suppliers.saveBank.mutate({
							...recordValues(
								data,
								bankFields.map(([key]) => key),
							),
							id: editor.row?.id,
							version: editor.row?.version,
							supplierId: id,
							isDefault: data.has("isDefault"),
						});
						await refreshed("银行账户已保存", result);
					}}
				>
					<RecordFields
						fields={bankFields}
						values={editor.row ? { ...editor.row, number: null } : undefined}
					/>
					{editor.row ? (
						<p className="text-sm text-muted-foreground">
							银行账号留空时保留现有账号。
						</p>
					) : null}
				</RecordSheet>
			) : null}
			{editor?.kind === "quote" ? (
				<SupplierQuoteEditor
					supplierId={id}
					cancel={close}
					save={async (input) => {
						const result = await client.suppliers.addQuote.mutate(input);
						await refreshed("报价已追加", result);
					}}
				/>
			) : null}
			<AlertDialog
				open={Boolean(deletion)}
				onOpenChange={(open) => {
					if (!open && !deleting) setDeletion(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>确认删除</AlertDialogTitle>
						<AlertDialogDescription>
							删除「{deletion?.name}」？此操作无法撤销。
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={deleting}>取消</AlertDialogCancel>
						<AlertDialogAction
							disabled={deleting}
							onClick={async (event) => {
								event.preventDefault();
								if (!deletion) return;
								setDeleting(true);
								try {
									await deletion.run();
									setDeletion(null);
								} catch (error) {
									toast.error(
										error instanceof Error ? error.message : "删除失败",
									);
								} finally {
									setDeleting(false);
								}
							}}
						>
							删除
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
