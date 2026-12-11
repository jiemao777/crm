import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	ConflictException,
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { InjectDatabase } from "../database/database.constants";
import { LogisticsService } from "../shipments/logistics.service";
import {
	logisticsRemoveBankInput,
	logisticsSaveBankInput,
	logisticsDeleteInput,
	logisticsSaveInput,
} from "../shipments/shipments.contracts";
import {
	supplierBankInput,
	supplierChildDeleteInput,
	supplierContactInput,
	supplierDeleteInput,
	supplierQuoteInput,
	supplierSaveInput,
} from "../suppliers/suppliers.contracts";
import { SuppliersService } from "../suppliers/suppliers.service";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { customerDocumentStorageRoot } from "../companies/customer-document-storage";
import { canAttachBank } from "./partner-create";
import { cleanupExpiredPartnerAttachments } from "./partner-attachment";
import { partnerPolicy } from "./partner-policy";
import {
	isBankOperation,
	canReviewPartner,
	isPartnerOperation,
	validatePartnerChange,
} from "./partner-review";
import type {
	partnerReviewDecisionInput,
	partnerReviewListInput,
} from "./partner-reviews.contracts";

const changeDetails = z.array(
	z.object({ key: z.string(), before: z.string(), after: z.string() }),
);

function fields(payload: Prisma.JsonValue) {
	if (!payload || typeof payload !== "object" || Array.isArray(payload))
		throw new ConflictException("审核资料格式有误");
	return Object.fromEntries(
		Object.entries(payload).filter(
			(entry): entry is [string, string | number | boolean] =>
				typeof entry[1] === "string" ||
				typeof entry[1] === "number" ||
				typeof entry[1] === "boolean",
		),
	);
}

@Injectable()
export class PartnerReviewsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(SuppliersService) private readonly suppliers: SuppliersService,
		@Inject(LogisticsService) private readonly logistics: LogisticsService,
	) {}

	async formOptions(actor: string, kind: "supplier" | "logistics") {
		const { grants } = await AccessService.effective(this.db, actor);
		if (
			!grantScopes(grants, kind, "read").includes("all") ||
			!(["create", "update"] as const).some((action) =>
				grantScopes(grants, kind, action).includes("all"),
			)
		)
			throw new ForbiddenException("没有档案维护权限");
		const policy = await partnerPolicy(this.db);
		const members =
			kind === "supplier"
				? await this.db.member.findMany({
						where: { organizationId: WORKSPACE_ID },
						select: { user: { select: { id: true, name: true } } },
						orderBy: { user: { name: "asc" } },
					})
				: [];
		return {
			currentUserId: actor,
			canAttachBank: canAttachBank(grants, kind, !!policy),
			attachmentsEnabled: !!customerDocumentStorageRoot(),
			members: members.map((m) => m.user),
		};
	}

	async list(actor: string, input: z.infer<typeof partnerReviewListInput>) {
		const policy = await partnerPolicy(this.db);
		const { grants } = await AccessService.effective(this.db, actor);
		const reviewer = canReviewPartner(
			grants,
			input.kind,
			policy?.reviewerId === actor,
		);
		if (!policy || !grantScopes(grants, input.kind, "read").includes("all"))
			return { enabled: false, reviewer: false, rows: [], total: 0 };
		const where = {
			kind: input.kind,
			status: input.status,
			...(!reviewer && { applicantId: actor }),
		};
		const [rows, total] = await Promise.all([
			this.db.partnerReview.findMany({
				where,
				include: { attachment: { select: { id: true, name: true } } },
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				skip: (input.page - 1) * 10,
				take: 10,
			}),
			this.db.partnerReview.count({ where }),
		]);
		const people = await this.db.user.findMany({
			where: { id: { in: rows.map((r) => r.applicantId) } },
			select: { id: true, name: true },
		});
		const names = new Map(people.map((p) => [p.id, p.name]));
		return {
			enabled: true,
			reviewer,
			total,
			rows: await Promise.all(
				rows.map(async (row) => {
					const canDecide =
						reviewer && actor !== row.applicantId && row.status === "pending";
					const creating = !row.recordKey.startsWith("id:");
					const details = changeDetails
						.parse(row.changes)
						.filter((field) => !(creating && field.key === "code"));
					const pending =
						row.status === "pending" && (reviewer || row.applicantId === actor);
					if (pending && (isBankOperation(row.operation) || creating)) {
						const payload = fields(row.payload);
						let before = payload.beforeNumber;
						if (
							before === undefined &&
							["bank.save", "bank.remove"].includes(row.operation) &&
							typeof payload.id === "string" &&
							typeof payload.supplierId === "string" &&
							typeof payload.version === "number"
						) {
							const existing = await this.db.supplierBankAccount.findFirst({
								where: {
									id: payload.id,
									supplierId: payload.supplierId,
									version: payload.version,
									crmDeletedAt: null,
								},
								select: { number: true },
							});
							if (existing) before = existing.number;
						}
						if (
							typeof before === "string" ||
							typeof payload.number === "string"
						) {
							const field = details.find((field) => field.key === "number");
							const number = {
								key: "number",
								before: String(before ?? field?.before ?? ""),
								after: row.operation.endsWith(".remove")
									? ""
									: String(payload.number || before || ""),
							};
							if (field) Object.assign(field, number);
							else details.push(number);
						}
					}
					return {
						attachment:
							row.status === "pending" && customerDocumentStorageRoot()
								? row.attachment
								: null,
						id: row.id,
						label: row.label,
						operation: row.operation,
						editing: !creating,
						applicant: names.get(row.applicantId) ?? "—",
						submitted: row.createdAt.toISOString(),
						status: row.status,
						details,
						canDecide,
					};
				}),
			),
		};
	}

	async decide(
		actor: string,
		input: z.infer<typeof partnerReviewDecisionInput>,
	) {
		for (let attempt = 0; ; attempt++)
			try {
				const result = await this.db.$transaction(
					async (tx) => {
						const policy = await partnerPolicy(tx);
						const access = await AccessService.effective(tx, actor);
						const authorizedKinds = (["supplier", "logistics"] as const).filter(
							(kind) =>
								canReviewPartner(
									access.grants,
									kind,
									policy?.reviewerId === actor,
								),
						);
						if (!policy || !authorizedKinds.length)
							throw new ForbiddenException("没有档案审核权限");
						const row = await tx.partnerReview.findUnique({
							where: { id: input.id },
						});
						if (!row) throw new NotFoundException("找不到档案申请");
						if (
							(row.kind !== "supplier" && row.kind !== "logistics") ||
							!authorizedKinds.includes(row.kind)
						)
							throw new ForbiddenException("无此类档案审核权限");
						if (row.applicantId === actor)
							throw new ForbiddenException("不能审核本人提交的档案");
						if (row.status !== "pending") {
							if (row.status === input.decision && row.reviewerId === actor)
								return { id: row.id };
							throw new ConflictException("此申请已经处理");
						}
						const payload = fields(row.payload);
						const { beforeNumber, ...data } = payload;
						const { number: privateNumber, ...publicPayload } = data;
						const updated = await tx.partnerReview.updateMany({
							where: { id: row.id, status: "pending" },
							data: {
								reviewerId: actor,
								status: input.decision,
								decidedAt: new Date(),
								...((privateNumber !== undefined ||
									beforeNumber !== undefined) && {
									payload: publicPayload,
								}),
							},
						});
						if (updated.count !== 1)
							throw new ConflictException("此申请已经处理");
						if (input.decision === "approved") {
							if (!isPartnerOperation(row.operation))
								throw new ConflictException("未知的档案操作");
							const snapshot = await validatePartnerChange(
								tx,
								row.applicantId,
								row.operation,
								data,
							);
							if (
								beforeNumber !== undefined &&
								snapshot.beforeNumber !== beforeNumber
							)
								throw new ConflictException("银行账号已变更，请重新提交");
							const result = await this.apply(
								tx,
								row.applicantId,
								row.operation,
								data,
							);
							await tx.partnerReview.update({
								where: { id: row.id },
								data: { resultId: result.id },
							});
						}
						if (input.decision === "rejected")
							await tx.partnerAttachment.updateMany({
								where: { reviewId: row.id },
								data: { expiresAt: new Date(), reviewId: null },
							});
						await tx.accessAudit.create({
							data: {
								actorId: actor,
								action: `partnerReview.${input.decision}`,
								targetId: row.id,
								after: {
									operation: row.operation,
									applicantId: row.applicantId,
								},
							},
						});
						return { id: row.id };
					},
					{ isolationLevel: "Serializable" },
				);
				if (input.decision === "rejected")
					await cleanupExpiredPartnerAttachments(this.db);
				return result;
			} catch (e) {
				if (isTransactionWriteConflict(e) && attempt < 7) continue;
				if (
					isTransactionWriteConflict(e) ||
					(e instanceof Prisma.PrismaClientKnownRequestError &&
						["P2002", "P2003", "P2025"].includes(e.code))
				)
					throw new ConflictException("档案已变更或编号冲突，请刷新核对");
				throw e;
			}
	}

	private apply(
		tx: Prisma.TransactionClient,
		actor: string,
		operation: string,
		data: ReturnType<typeof fields>,
	) {
		switch (operation) {
			case "supplier.save":
				return this.suppliers.save(actor, supplierSaveInput.parse(data), tx);
			case "supplier.remove":
				return this.suppliers.remove(
					actor,
					supplierDeleteInput.parse(data),
					tx,
				);
			case "contact.save":
				return this.suppliers.saveContact(
					actor,
					supplierContactInput.parse(data),
					tx,
				);
			case "contact.remove":
				return this.suppliers.removeContact(
					actor,
					supplierChildDeleteInput.parse(data),
					tx,
				);
			case "bank.save":
				return this.suppliers.saveBank(
					actor,
					supplierBankInput.parse(data),
					tx,
				);
			case "bank.remove":
				return this.suppliers.removeBank(
					actor,
					supplierChildDeleteInput.parse(data),
					tx,
				);
			case "quote.add":
				return this.suppliers.addQuote(
					actor,
					supplierQuoteInput.parse(data),
					tx,
				);
			case "logistics.bank.save":
				return this.logistics.saveBank(
					actor,
					logisticsSaveBankInput.parse(data),
					tx,
				);
			case "logistics.bank.remove":
				return this.logistics.removeBank(
					actor,
					logisticsRemoveBankInput.parse(data),
					tx,
				);
			case "logistics.save":
				return this.logistics.save(actor, logisticsSaveInput.parse(data), tx);
			case "logistics.remove":
				return this.logistics.remove(
					actor,
					logisticsDeleteInput.parse(data),
					tx,
				);
			default:
				throw new ConflictException("未知的档案操作");
		}
	}
}
