import type { Db, Prisma } from "@crm/db";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { CustomerFieldAccessService } from "../access/customer-field-access.service";
import { requireWorkspaceRole } from "../crm/access";
import { customerExportInput } from "./customer-export.contracts";
import { customerExportFilters } from "./customer-export-jobs.contracts";
import {
	customerFieldSnapshot,
	exportCustomFields,
} from "./customer-field-transfer";

export const customerExportConfiguration = z
	.object({
		columns: customerExportInput.shape.columns.unwrap(),
		language: customerExportInput.shape.language.unwrap(),
		filters: customerExportFilters.optional(),
		customFields: z.array(customerFieldSnapshot).max(230).optional(),
	})
	.strict();

export async function assertCustomerExportSnapshotAccess(
	db: Db,
	userId: string,
	job: {
		id: string;
		total: number;
		attempts: number;
		configuration: Prisma.JsonValue;
	},
) {
	await requireWorkspaceRole(db, userId);
	const access = new AccessService(db);
	await access.assert(userId, "company", "read");
	await access.assert(userId, "company", "export");
	const parsed = customerExportConfiguration.parse(job.configuration);
	if (
		parsed.columns.some((column) => column.startsWith("custom_")) &&
		!parsed.customFields
	)
		throw new ConflictException("自定义字段快照缺失，请重新导出");
	await exportCustomFields(db, parsed.columns, parsed.customFields);
	if (
		!Number.isSafeInteger(job.total) ||
		job.total < 1 ||
		job.total > 100000 ||
		job.attempts < 1
	)
		throw new ConflictException("导出客户快照无效");
	const contactsRequested = parsed.columns.some((column) =>
		column.startsWith("primaryContact"),
	);
	const companyRead = await access.scope(userId, "company", "read");
	const companyExport = await access.scope(userId, "company", "export");
	let contactRead: Prisma.ContactWhereInput = {};
	let contactExport: Prisma.ContactWhereInput = {};
	if (contactsRequested) {
		await access.assert(userId, "contact", "read");
		await access.assert(userId, "contact", "export");
		contactRead = await access.scope(userId, "contact", "read");
		contactExport = await access.scope(userId, "contact", "export");
	}
	for (let offset = 0; offset < job.total; offset += 1000) {
		const items = await db.customerExportJobItem.findMany({
			where: {
				jobId: job.id,
				ordinal: { gte: offset, lt: Math.min(offset + 1000, job.total) },
			},
			orderBy: { ordinal: "asc" },
			take: 1000,
			select: {
				ordinal: true,
				companyId: true,
				primaryContactId: true,
				renderedAttempt: true,
			},
		});
		if (
			items.length !== Math.min(1000, job.total - offset) ||
			items.some(
				(item, index) =>
					item.ordinal !== offset + index ||
					item.renderedAttempt !== job.attempts,
			)
		)
			throw new ConflictException("导出客户快照尚未完整生成");
		const ids = items.map((item) => item.companyId);
		await new CustomerFieldAccessService(db).assertExport(
			userId,
			ids,
			parsed.columns,
		);
		if (
			(await db.company.count({
				where: { AND: [{ id: { in: ids } }, companyRead, companyExport] },
			})) !== ids.length
		)
			throw new NotFoundException("导出客户不存在或无读取／导出权限");
		const contactIds = [
			...new Set(
				items.flatMap((item) =>
					item.primaryContactId ? [item.primaryContactId] : [],
				),
			),
		];
		if (!contactsRequested && contactIds.length > 0)
			throw new ConflictException("导出联系人快照无效");
		if (
			contactsRequested &&
			(await db.contact.count({
				where: {
					AND: [{ id: { in: contactIds } }, contactRead, contactExport],
				},
			})) !== contactIds.length
		)
			throw new NotFoundException("导出联系人不存在或无读取／导出权限");
	}
	if (
		(await db.customerExportJobItem.count({ where: { jobId: job.id } })) !==
		job.total
	)
		throw new ConflictException("导出客户快照数量已变化");
}
