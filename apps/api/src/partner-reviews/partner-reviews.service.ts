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
import { partnerPolicy } from "./partner-policy";
import {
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
			rows: rows.map((row) => {
				return {
					id: row.id,
					label: row.label,
					operation: row.operation,
					editing: row.recordKey.startsWith("id:"),
					applicant: names.get(row.applicantId) ?? "—",
					submitted: row.createdAt.toISOString(),
					status: row.status,
					details: changeDetails.parse(row.changes),
					canDecide:
						reviewer && actor !== row.applicantId && row.status === "pending",
				};
			}),
		};
	}

	async decide(
		actor: string,
		input: z.infer<typeof partnerReviewDecisionInput>,
	) {
		try {
			return await this.db.$transaction(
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
					const updated = await tx.partnerReview.updateMany({
						where: { id: row.id, status: "pending" },
						data: {
							reviewerId: actor,
							status: input.decision,
							decidedAt: new Date(),
						},
					});
					if (updated.count !== 1)
						throw new ConflictException("此申请已经处理");
					if (input.decision === "approved") {
						const data = fields(row.payload);
						if (!isPartnerOperation(row.operation))
							throw new ConflictException("未知的档案操作");
						await validatePartnerChange(
							tx,
							row.applicantId,
							row.operation,
							data,
						);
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
					await tx.accessAudit.create({
						data: {
							actorId: actor,
							action: "partnerReview." + input.decision,
							targetId: row.id,
							after: { operation: row.operation, applicantId: row.applicantId },
						},
					});
					return { id: row.id };
				},
				{ isolationLevel: "Serializable" },
			);
		} catch (e) {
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
