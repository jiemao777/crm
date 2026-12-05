import { type Db, Prisma } from "@crm/db";
import { ConflictException } from "@nestjs/common";
import { reserveWorkflowNumber } from "../access/workflow-number";

export async function reserveSalesOrderDocumentNumber(
	db: Db,
	requestId: string,
	kind: string,
	fingerprint: string,
) {
	const day = new Date().toISOString().slice(0, 10);
	for (let attempt = 0; attempt < 5; attempt++) {
		try {
			return await db.$transaction(async (tx) => {
				const prior = await tx.salesOrderDocumentNumberReservation.findUnique({
					where: { requestId },
				});
				if (prior) {
					if (prior.kind !== kind || prior.fingerprint !== fingerprint)
						throw new ConflictException("单据生成请求已用于另一份单据");
					return prior.number;
				}
				if (kind !== "CI" && kind !== "PL" && kind !== "CONTRACT")
					throw new ConflictException("该单据类型使用独立编号规则");
				const number = await reserveWorkflowNumber(tx, kind, day);
				await tx.salesOrderDocumentNumberReservation.create({
					data: { requestId, kind, number, fingerprint },
				});
				return number;
			});
		} catch (error) {
			if (
				!(error instanceof Prisma.PrismaClientKnownRequestError) ||
				!["P2002", "P2034"].includes(error.code)
			)
				throw error;
		}
	}
	throw new ConflictException("单据编号正在被其他请求占用，请重试");
}
