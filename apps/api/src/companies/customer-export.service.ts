import { type Db, Prisma } from "@crm/db";
import { contactDisplayName } from "@crm/db/contact-display-name";
import {
	customerAnnualPurchaseOptions,
	customerPurchaseIntentOptions,
} from "@crm/db/customer-field-options";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	customerExportCsv,
	customerExportInput,
} from "./customer-export.contracts";
import {
	contactExportSelection,
	customerExportSelection,
} from "./customer-export-access";
import { customerExportGroupPath } from "./customer-export-group-path";
import {
	type CustomerFieldSnapshot,
	customFieldExportValues,
	exportCustomFields,
} from "./customer-field-transfer";
import { customerMainProductIndex } from "./customer-main-products.catalog";
import { customerTagReadScope } from "./customer-tags.logic";

@Injectable()
export class CustomerExportService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async selected(userId: string, input: z.infer<typeof customerExportInput>) {
		const { sources, ...result } = await this.render(userId, input);
		return result;
	}

	async render(
		userId: string,
		input: z.infer<typeof customerExportInput>,
		auditAction:
			| "customer.export"
			| "customer.export.batch" = "customer.export",
		expectedCustomFields?: CustomerFieldSnapshot[],
	) {
		input = customerExportInput.parse(input);
		const language = input.language ?? "zh";
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx, userId);
				const where = await customerExportSelection(
					tx as Db,
					userId,
					input.ids,
					input.columns,
				);
				const customFields = await exportCustomFields(
					tx,
					input.columns,
					expectedCustomFields,
				);
				const rows = await tx.company.findMany({
					where,
					select: {
						id: true,
						customFields: true,
						name: true,
						country: true,
						industry: true,
						website: true,
						phone: true,
						fax: true,
						email: true,
						city: true,
						customerLevel: true,
						leadSource: true,
						additionalLeadSources: true,
						productInterest: true,
						mainProductCategoryIds: true,
						language: true,
						timezone: true,
						description: true,
						customerStage: { select: { name: true } },
						businessType: { select: { name: true } },
						customerStarRating: true,
						createdAt: true,
						updatedAt: true,
						purchaseIntent: true,
						annualPurchaseBand: true,
						customerType: true,
						owner: { select: { name: true } },
						primaryContactId: true,
						customerGroups: {
							select: {
								group: {
									select: {
										id: true,
										name: true,
										parentId: true,
										parent: {
											select: {
												id: true,
												name: true,
												parentId: true,
												parent: {
													select: { id: true, name: true, parentId: true },
												},
											},
										},
									},
								},
							},
						},
						customerTags: {
							where: { tag: { is: customerTagReadScope(userId) } },
							select: { tag: { select: { name: true, scope: true } } },
						},
					},
				});
				if (rows.length !== input.ids.length)
					throw new NotFoundException("所选客户不存在或无读取／导出权限");
				const contacts = new Map<
					string,
					{
						firstName: string;
						lastName: string | null;
						nickname: string | null;
						email: string | null;
						phone: string | null;
					}
				>();
				if (
					input.columns?.some((column) => column.startsWith("primaryContact"))
				) {
					const ids = [
						...new Set(
							rows.flatMap((row) =>
								row.primaryContactId ? [row.primaryContactId] : [],
							),
						),
					];
					const permitted = await tx.contact.findMany({
						where: await contactExportSelection(tx as Db, userId, ids),
						select: {
							id: true,
							firstName: true,
							lastName: true,
							nickname: true,
							email: true,
							phone: true,
						},
					});
					if (permitted.length !== ids.length)
						throw new NotFoundException("主要联系人不存在或无读取／导出权限");
					for (const contact of permitted) contacts.set(contact.id, contact);
				}
				const byId = new Map(rows.map((row) => [row.id, row]));
				const ordered = input.ids.map((id) => {
					const row = byId.get(id);
					if (!row) throw new NotFoundException("客户不存在");
					const contact = row.primaryContactId
						? contacts.get(row.primaryContactId)
						: undefined;
					let mainProducts: string | null = null;
					if (input.columns?.includes("mainProducts")) {
						try {
							mainProducts = customerMainProductIndex
								.resolveSelection(row.mainProductCategoryIds)
								.map((item) => item.path.join(" / "))
								.join("\n");
						} catch {
							throw new BadRequestException(
								"主营产品分类无效，请重新选择后导出",
							);
						}
					}
					return {
						...row,
						leadSource:
							[row.leadSource, ...(row.additionalLeadSources ?? [])]
								.filter(Boolean)
								.join("、") || null,
						...customFieldExportValues(row.customFields, customFields),
						mainProducts,
						ownerName: row.owner?.name ?? null,
						primaryContactName: contact ? contactDisplayName(contact) : null,
						primaryContactEmail: contact?.email ?? null,
						primaryContactPhone: contact?.phone ?? null,
						customerGroups: (row.customerGroups ?? [])
							.map((membership) =>
								input.columns?.includes("customerGroups")
									? customerExportGroupPath(membership.group)
									: membership.group.name,
							)
							.sort()
							.join("\n"),
						companyTags: (row.customerTags ?? [])
							.filter((assignment) => assignment.tag.scope === "COMPANY")
							.map((assignment) => assignment.tag.name)
							.sort()
							.join("\n"),
						personalTags: (row.customerTags ?? [])
							.filter((assignment) => assignment.tag.scope === "PRIVATE")
							.map((assignment) => assignment.tag.name)
							.sort()
							.join("\n"),
						customerStage: row.customerStage?.name ?? null,
						businessType: row.businessType?.name ?? null,
						customerStarRating: row.customerStarRating?.toString() ?? null,
						createdAt: row.createdAt?.toISOString() ?? null,
						updatedAt: row.updatedAt?.toISOString() ?? null,
						purchaseIntent:
							customerPurchaseIntentOptions(language).find(
								(option) => option.value === row.purchaseIntent,
							)?.label ?? null,
						annualPurchaseBand:
							customerAnnualPurchaseOptions(language).find(
								(option) => option.value === row.annualPurchaseBand,
							)?.label ?? null,
						customerType: row.customerType
							? {
									LEAD: { zh: "潜在客户", en: "Lead" },
									BUYER: { zh: "买家", en: "Buyer" },
									DISTRIBUTOR: { zh: "经销商", en: "Distributor" },
									AGENT: { zh: "代理商", en: "Agent" },
									CUSTOMER: { zh: "客户", en: "Customer" },
								}[row.customerType][language]
							: null,
					};
				});
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						action: auditAction,
						targetId: WORKSPACE_ID,
						after: { count: rows.length, format: "CSV" },
					},
				});
				return {
					sources: input.ids.map((companyId) => {
						const primaryContactId = byId.get(companyId)?.primaryContactId;
						return {
							companyId,
							primaryContactId:
								primaryContactId && contacts.has(primaryContactId)
									? primaryContactId
									: null,
						};
					}),
					filename: "customers.csv",
					csv: customerExportCsv(
						ordered,
						input.columns,
						language,
						Object.fromEntries(
							customFields.map((field) => [`custom_${field.id}`, field.name]),
						),
					),
					count: rows.length,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}
