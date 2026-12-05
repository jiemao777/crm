import { Prisma } from "@crm/db";
import { ConflictException } from "@nestjs/common";

export const workflowNumberKinds = [
	"PO",
	"SHIP",
	"CI",
	"PL",
	"CONTRACT",
	"PR",
	"RCPT",
] as const;
export type WorkflowNumberKind = (typeof workflowNumberKinds)[number];

const document = ["salesOrderDocumentSequence", "value", "单据"] as const;
const sequences = {
	PO: ["purchaseOrderSequence", "lastValue", "采购订单"],
	SHIP: ["shipmentSequence", "value", "出运安排"],
	CI: document,
	PL: document,
	CONTRACT: document,
	PR: ["paymentRequestSequence", "lastValue", "请款单"],
	RCPT: ["receiptSequence", "lastValue", "收款单"],
} as const;

const ledgers = [
	["purchaseOrder", "poNumber", true],
	["shipment", "shipmentNumber", true],
	["paymentRequest", "requestNumber", true],
	["receipt", "receiptNumber", false],
	["salesOrderDocumentNumberReservation", "number", false],
	["salesOrderDocumentGeneration", "number", false],
	["salesOrder", "orderNumber", true],
	["quotation", "quoteNumber", false],
] as const;

export async function reserveWorkflowNumber(
	tx: Pick<Prisma.TransactionClient, "$queryRaw">,
	kind: WorkflowNumberKind,
	day: string,
) {
	const month = day.slice(0, 7).replace("-", "");
	const [sequence, counter, label] = sequences[kind];
	const table = Prisma.raw(`"${sequence}"`);
	const column = Prisma.raw(`"${counter}"`);
	const typeColumn =
		sequence === document[0] ? Prisma.sql`kind,` : Prisma.empty;
	const typeValue =
		sequence === document[0] ? Prisma.sql`${kind},` : Prisma.empty;
	const observed = Prisma.join(
		ledgers.map(([name, field, archive]) => {
			const key = Prisma.raw(`"${field}"`);
			const source = Prisma.raw(`"${name}"`);
			return Prisma.sql`SELECT RIGHT(${key}, 4)::integer AS value
			FROM ${source}, rule
			WHERE ${key} LIKE rule.prefix || '%' AND ${key} ~ ('^' || rule.prefix || '[0-9]{4}$')
			${archive ? Prisma.sql`AND "legacySource" IS NULL` : Prisma.empty}`;
		}),
		" UNION ALL ",
	);
	const [row] = await tx.$queryRaw<{ prefix: string; value: number }[]>`
		WITH rule AS (
			SELECT COALESCE((SELECT "numberPrefixes" ->> ${kind} FROM "workflowRules" WHERE id = 'workspace'), ${kind})
				|| '-' || ${month} || '-' AS prefix
		), observed AS (
			SELECT COALESCE(MAX(value), 0) AS maximum FROM (${observed}) issued
		), reserved AS (
			INSERT INTO ${table} (${typeColumn} month, ${column})
			SELECT ${typeValue} ${month}, maximum + 1 FROM observed WHERE maximum < 9999
			ON CONFLICT (${typeColumn} month) DO UPDATE
			SET ${column} = GREATEST(${table}.${column} + 1, EXCLUDED.${column})
			WHERE ${table}.${column} < 9999
			RETURNING ${column} AS value
		)
		SELECT rule.prefix, reserved.value FROM rule, reserved`;
	if (!row) throw new ConflictException(`${label}当月编号已用完`);
	return `${row.prefix}${String(row.value).padStart(4, "0")}`;
}
