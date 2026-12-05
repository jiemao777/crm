import { Prisma } from "./generated/prisma/client";
import { WORKSPACE_ID } from "./workspace";

const existingCustomerNumberBounds = Prisma.sql`SELECT COALESCE(MAX(CASE
	WHEN btrim("customerNumber") ~ '^[0-9]+$' AND length(btrim("customerNumber")) <= 100
	THEN btrim("customerNumber")::numeric ELSE NULL END), 0)::text AS maximum,
	COALESCE(bool_or(btrim("customerNumber") ~ '^[0-9]+$' AND length(btrim("customerNumber")) > 100), false) AS overflow
	FROM "company"`;

export class CustomerNumberExhaustedError extends Error {
	constructor() {
		super("客户自增编号超出可保存长度，请检查已有编号");
		this.name = "CustomerNumberExhaustedError";
	}
}

export async function previewCustomerNumber(
	db: Pick<Prisma.TransactionClient, "$queryRaw">,
): Promise<string> {
	const [preview] = await db.$queryRaw<
		Array<{ value: string; overflow: boolean }>
	>`
		SELECT (GREATEST(bounds.maximum::numeric, COALESCE((
			SELECT "value" FROM "customerNumberSequence" WHERE "id" = ${WORKSPACE_ID}
		), 0)) + 1)::text AS value, bounds.overflow
		FROM (${existingCustomerNumberBounds}) AS bounds`;
	if (!preview || preview.overflow || preview.value.length > 100)
		throw new CustomerNumberExhaustedError();
	return preview.value;
}

export async function reserveCustomerNumber(
	tx: Prisma.TransactionClient,
	raw?: string | null,
	generate = true,
): Promise<string | null> {
	try {
		return await reserveCustomerNumberTransaction(tx, raw, generate);
	} catch (error) {
		if (
			error instanceof Prisma.PrismaClientKnownRequestError &&
			error.code === "P2010"
		) {
			const driver = error.meta?.driverAdapterError;
			if (
				typeof driver === "object" &&
				driver !== null &&
				"cause" in driver &&
				typeof driver.cause === "object" &&
				driver.cause !== null &&
				"kind" in driver.cause &&
				driver.cause.kind === "TransactionWriteConflict"
			)
				throw new Prisma.PrismaClientKnownRequestError(
					"客户编号分配发生事务冲突，请重试",
					{ code: "P2034", clientVersion: error.clientVersion },
				);
		}
		throw error;
	}
}

async function reserveCustomerNumberTransaction(
	tx: Prisma.TransactionClient,
	raw?: string | null,
	generate = true,
): Promise<string | null> {
	const supplied = raw?.trim() || null;
	if (supplied && !/^[0-9]+$/.test(supplied)) return supplied;
	if (!supplied && !generate) return null;
	if (supplied && supplied.length > 100)
		throw new CustomerNumberExhaustedError();
	const [existing] = await tx.$queryRaw<
		Array<{ maximum: string; overflow: boolean }>
	>(existingCustomerNumberBounds);
	if (!existing || existing.overflow) throw new CustomerNumberExhaustedError();
	const increment = supplied ? 0 : 1;
	const minimum = supplied
		? (BigInt(supplied) > BigInt(existing.maximum)
				? BigInt(supplied)
				: BigInt(existing.maximum)
			).toString()
		: existing.maximum;
	const [reserved] = await tx.$queryRaw<Array<{ value: string }>>`
		INSERT INTO "customerNumberSequence" ("id", "value", "updatedAt")
		VALUES (${WORKSPACE_ID}, ${minimum}::numeric + ${increment}, CURRENT_TIMESTAMP)
		ON CONFLICT ("id") DO UPDATE SET
			"value" = GREATEST("customerNumberSequence"."value", ${minimum}::numeric) + ${increment},
			"updatedAt" = CURRENT_TIMESTAMP
		RETURNING "value"::text AS value`;
	if (!reserved || reserved.value.length > 100)
		throw new CustomerNumberExhaustedError();
	return supplied ?? reserved.value;
}
