import type { Db } from "@crm/db";
import { NotFoundException } from "@nestjs/common";

export async function validateCustomerScheduleAttachments(
	db: Db,
	companyId: string,
	documentIds: string[],
) {
	if (!documentIds.length) return;
	const count = await db.customerDocument.count({
		where: {
			id: { in: documentIds },
			companyId,
			status: "READY",
			deletedAt: null,
		},
	});
	if (count !== documentIds.length)
		throw new NotFoundException("日程附件不存在、未就绪或不属于此客户");
}
