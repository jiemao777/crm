import { type Db, Prisma } from "@crm/db";
import { normalizeLogisticsKind } from "@crm/db/partner-field-options";
import { grantScopes } from "@crm/db/access-policy";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import {
	canEditPartner,
	proposePartnerChange,
} from "../partner-reviews/partner-review";
import {
	allocatePartnerCode,
	applyInitialPartnerFields,
} from "../partner-reviews/partner-create";
import { customerDocumentStorageRoot } from "../companies/customer-document-storage";
import { partnerPolicy } from "../partner-reviews/partner-policy";
import { maskBankNumber } from "../deals/order-fund-account";
import { paginate } from "../trpc/list-input";
import type {
	logisticsSaveBankInput,
	logisticsRemoveBankInput,
	logisticsDeleteInput,
	logisticsListInput,
	logisticsSaveInput,
} from "./shipments.contracts";
import { shipmentWriteConflict, shipSearch, shipText } from "./shipments.logic";
import type { ShipmentAccess } from "./shipments.scope";

type Tx = Prisma.TransactionClient;
type SaveInput = z.infer<typeof logisticsSaveInput>;
const companyFields = {
	id: true,
	code: true,
	name: true,
	shortName: true,
	englishName: true,
	kind: true,
	contactPerson: true,
	phone: true,
	fax: true,
	email: true,
	address: true,
	website: true,
	countryCode: true,
	province: true,
	city: true,
	postcode: true,
	taxNumber: true,
	advantages: true,
	settlementCurrency: true,
	notes: true,
	active: true,
	version: true,
	legacySource: true,
	legacyNumber: true,
	createdAt: true,
	updatedAt: true,
} satisfies Prisma.LogisticsCompanySelect;
type CompanyHeader = Prisma.LogisticsCompanyGetPayload<{
	select: typeof companyFields;
}>;

function logisticsPermission(
	access: ShipmentAccess,
	action: "read" | "create" | "update" | "delete",
) {
	return grantScopes(access.grants, "logistics", action).includes("all");
}

function requireLogistics(
	access: ShipmentAccess,
	action: Parameters<typeof logisticsPermission>[1],
) {
	if (
		!logisticsPermission(access, "read") ||
		!logisticsPermission(access, action)
	)
		throw new ForbiddenException("没有执行此物流操作的权限");
}

function presentCompany(row: CompanyHeader) {
	return {
		...row,
		code: row.legacyNumber ?? row.code,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

@Injectable()
export class LogisticsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(userId: string, input: z.infer<typeof logisticsListInput>) {
		const access = await AccessService.effective(this.db, userId);
		requireLogistics(access, "read");
		const q = shipSearch(input.q);
		const where = {
			deletedAt: null,
			legacySource:
				input.source === "all"
					? undefined
					: input.source === "fumeng"
						? "FUMENG"
						: null,
			active: input.active,
			OR: input.q
				? [
						{ name: q },
						{ englishName: q },
						{ shortName: q },
						{ code: q },
						{ legacyNumber: q },
						{ contactPerson: q },
					]
				: undefined,
		} satisfies Prisma.LogisticsCompanyWhereInput;
		const [rows, total] = await Promise.all([
			this.db.logisticsCompany.findMany({
				where,
				...paginate(input),
				select: companyFields,
				orderBy: [{ name: "asc" }, { code: "asc" }, { id: "asc" }],
			}),
			this.db.logisticsCompany.count({ where }),
		]);
		return {
			rows: rows.map(presentCompany),
			total,
			page: input.page,
			pageSize: input.pageSize,
			canCreate: logisticsPermission(access, "create"),
		};
	}

	async detail(userId: string, id: string) {
		const access = await AccessService.effective(this.db, userId);
		requireLogistics(access, "read");
		const row = await this.db.logisticsCompany.findFirst({
			where: { id, deletedAt: null },
			select: {
				...companyFields,
				createdById: true,
				createdBy: { select: { name: true } },
				documents: { select: { id: true, name: true, documentType: true } },
				contacts: {
					orderBy: [{ isPrimary: "desc" }, { name: "asc" }, { id: "asc" }],
					select: {
						id: true,
						name: true,
						salutation: true,
						gender: true,
						position: true,
						department: true,
						email: true,
						phone: true,
						phone2: true,
						mobile: true,
						fax: true,
						isPrimary: true,
						notes: true,
					},
				},
				bankAccounts: {
					orderBy: [{ isDefault: "desc" }, { bankName: "asc" }, { id: "asc" }],
					select: {
						id: true,
						bankName: true,
						accountName: true,
						accountNo: true,
						version: true,
						notes: true,
						swiftCode: true,
						branch: true,
						currency: true,
						isDefault: true,
					},
				},
			},
		});
		if (!row) throw new NotFoundException("找不到物流公司");
		const { contacts, bankAccounts, documents, ...company } = row;
		const editable =
			!row.legacySource &&
			(await canEditPartner(
				this.db,
				"logistics",
				row,
				userId,
				await partnerPolicy(this.db),
			));
		return {
			...presentCompany(company),
			createdBy: row.createdBy,
			canRevealBankNumber: true,
			documents: customerDocumentStorageRoot() ? documents : [],
			contacts,
			bankAccounts: bankAccounts.map(({ accountNo, ...account }) => ({
				...account,
				maskedAccountNo: maskBankNumber(accountNo),
			})),
			canUpdate: editable && logisticsPermission(access, "update"),
			canDelete: editable && logisticsPermission(access, "delete"),
		};
	}

	async bankNumber(userId: string, logisticsCompanyId: string, id: string) {
		const access = await AccessService.effective(this.db, userId);
		requireLogistics(access, "read");
		const account = await this.db.logisticsBankAccount.findFirst({
			where: {
				id,
				logisticsCompanyId,
				logisticsCompany: { deletedAt: null },
			},
			select: { accountNo: true },
		});
		if (!account) throw new NotFoundException("物流银行账户不存在");
		return { number: account.accountNo };
	}

	saveBank(
		userId: string,
		input: z.infer<typeof logisticsSaveBankInput>,
		reviewTx?: Tx,
	) {
		return this.write(
			async (tx) => {
				const { id, logisticsCompanyId, version, number, ...fields } = input;
				const where = {
					logisticsCompanyId,
					version,
					AND: { legacySourceId: null },
				};
				if (fields.isDefault)
					await tx.logisticsBankAccount.updateMany({
						where: {
							logisticsCompanyId,
							isDefault: true,
							...(id && { id: { not: id } }),
						},
						data: { isDefault: false, version: { increment: 1 } },
					});
				const select = { id: true, version: true };
				const row = id
					? await tx.logisticsBankAccount.update({
							where: { ...where, id },
							data: {
								...fields,
								accountNo: number || undefined,
								version: { increment: 1 },
							},
							select,
						})
					: await tx.logisticsBankAccount.create({
							data: { ...fields, logisticsCompanyId, accountNo: number! },
							select,
						});
				await tx.accessAudit.create({
					data: {
						targetId: row.id,
						actorId: userId,
						action: id ? "logistics.bank.update" : "logistics.bank.create",
						after: { version: row.version },
					},
				});
				return row;
			},
			reviewTx,
			(tx) => proposePartnerChange(tx, userId, "logistics.bank.save", input),
		);
	}

	removeBank(
		userId: string,
		input: z.infer<typeof logisticsRemoveBankInput>,
		reviewTx?: Tx,
	) {
		return this.write(
			async (tx) => {
				const row = await tx.logisticsBankAccount.delete({
					where: { ...input, AND: { legacySourceId: null } },
					select: { id: true, version: true },
				});
				await tx.accessAudit.create({
					data: {
						targetId: row.id,
						actorId: userId,
						action: "logistics.bank.delete",
						before: { version: row.version },
					},
				});
				return row;
			},
			reviewTx,
			(tx) => proposePartnerChange(tx, userId, "logistics.bank.remove", input),
		);
	}

	save(userId: string, input: SaveInput, reviewTx?: Tx) {
		return this.write(
			async (tx) => {
				const access = await AccessService.effective(tx, userId);
				requireLogistics(access, input.id ? "update" : "create");
				const current = input.id
					? await this.current(tx, input.id, input.version)
					: null;
				const code =
					current?.code ?? (await allocatePartnerCode(tx, "logistics"));
				const data = {
					code,
					normalizedCode: current?.normalizedCode ?? code,
					name: input.name,
					active: input.active,
					shortName: shipText(input.shortName),
					englishName: shipText(input.englishName),
					kind: input.kind
						? normalizeLogisticsKind(input.kind)
						: current
							? null
							: "other",
					contactPerson: shipText(input.contactPerson),
					phone: shipText(input.phone),
					fax: shipText(input.fax),
					email: shipText(input.email),
					address: shipText(input.address),
					website: shipText(input.website),
					countryCode: shipText(input.countryCode),
					province: shipText(input.province),
					city: shipText(input.city),
					postcode: shipText(input.postcode),
					taxNumber: shipText(input.taxNumber),
					advantages: shipText(input.advantages),
					settlementCurrency: shipText(input.settlementCurrency),
					notes: shipText(input.notes),
				};
				const row = current
					? await tx.logisticsCompany.update({
							where: {
								id: current.id,
								version: current.version,
								legacySource: null,
								deletedAt: null,
							},
							data: { ...data, version: { increment: 1 } },
							select: companyFields,
						})
					: await tx.logisticsCompany.create({
							data: { ...data, createdById: userId },
							select: companyFields,
						});
				if (!current)
					await applyInitialPartnerFields(
						tx,
						userId,
						"logistics",
						row,
						input,
						access.grants,
						!!reviewTx,
					);
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						targetId: row.id,
						action: current ? "logistics.update" : "logistics.create",
						before: current ? auditCompany(current) : undefined,
						after: auditCompany(row),
					},
				});
				return presentCompany(row);
			},
			reviewTx,
			(tx) => proposePartnerChange(tx, userId, "logistics.save", input),
		);
	}

	remove(
		userId: string,
		input: z.infer<typeof logisticsDeleteInput>,
		reviewTx?: Tx,
	) {
		return this.write(
			async (tx) => {
				const access = await AccessService.effective(tx, userId);
				requireLogistics(access, "delete");
				const row = await this.current(tx, input.id, input.version);
				const updated = await tx.logisticsCompany.update({
					where: {
						id: row.id,
						version: row.version,
						legacySource: null,
						deletedAt: null,
					},
					data: {
						active: false,
						deletedAt: new Date(),
						version: { increment: 1 },
					},
					select: { id: true, code: true, active: true, version: true },
				});
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						targetId: row.id,
						action: "logistics.delete",
						before: auditCompany(row),
						after: auditCompany(updated),
					},
				});
				return { id: updated.id, version: updated.version };
			},
			reviewTx,
			(tx) => proposePartnerChange(tx, userId, "logistics.remove", input),
		);
	}

	private async current(tx: Tx, id: string, version: number | undefined) {
		const row = await tx.logisticsCompany.findFirst({
			where: { id, deletedAt: null },
			select: {
				id: true,
				code: true,
				normalizedCode: true,
				active: true,
				version: true,
				legacySource: true,
			},
		});
		if (!row) throw new NotFoundException("找不到物流公司");
		if (row.legacySource)
			throw new ForbiddenException("孚盟历史物流公司为只读");
		if (row.version !== version)
			throw new ConflictException("物流公司已更新，请刷新后重试");
		return row;
	}

	private write<T>(
		operation: (tx: Tx) => Promise<T>,
		reviewTx: Tx | undefined,
		propose: (tx: Tx) => ReturnType<typeof proposePartnerChange>,
	) {
		if (reviewTx) return operation(reviewTx);
		return withAccess(null, async () => {
			for (let attempt = 0; ; attempt++) {
				try {
					return await this.db.$transaction(
						async (tx) => (await propose(tx)) ?? operation(tx),
						{
							isolationLevel: "Serializable",
						},
					);
				} catch (error) {
					if (!shipmentWriteConflict(error, attempt)) throw error;
					await new Promise<void>((resolve) =>
						setTimeout(resolve, 12 * (attempt + 1)),
					);
				}
			}
		});
	}
}

function auditCompany(row: { code: string; active: boolean; version: number }) {
	return { code: row.code, active: row.active, version: row.version };
}
