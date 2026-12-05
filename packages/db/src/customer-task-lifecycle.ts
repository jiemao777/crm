import type { Prisma } from "./generated/prisma/client";

type CustomerTaskSubject = {
	companyId?: string | null;
	contactId?: string | null;
	dealId?: string | null;
	emailThreadId?: string | null;
};

export async function lockCustomerTaskSubjects(
	database: Prisma.TransactionClient,
	targets: CustomerTaskSubject[],
) {
	const ids = new Set<string>();
	for (const target of targets) {
		const companies = await database.$queryRaw<Array<{ id: string }>>`
			SELECT id FROM (
				SELECT ${target.companyId ?? null}::text AS id
				UNION SELECT "companyId" FROM contact WHERE id=${target.contactId ?? null}
				UNION SELECT "companyId" FROM deal WHERE id=${target.dealId ?? null}
				UNION SELECT e."companyId" FROM "emailThread" e WHERE e.id=${target.emailThreadId ?? null}
				UNION SELECT c."companyId" FROM "emailThread" e JOIN contact c ON c.id=e."contactId" WHERE e.id=${target.emailThreadId ?? null}
				UNION SELECT d."companyId" FROM "emailThread" e JOIN deal d ON d.id=e."dealId" WHERE e.id=${target.emailThreadId ?? null}
			) subjects WHERE id IS NOT NULL
		`;
		for (const company of companies) ids.add(company.id);
	}
	for (const id of [...ids].sort())
		await database.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer-task-lifecycle:${id}`}))`;
}

export async function customerTaskIsActive(
	database: Prisma.TransactionClient,
	target: {
		companyId?: string | null;
		contactId?: string | null;
		dealId?: string | null;
		emailThreadId?: string | null;
	},
	lockForEnqueue = false,
): Promise<boolean> {
	if (
		!target.companyId &&
		!target.contactId &&
		!target.dealId &&
		!target.emailThreadId
	)
		return true;
	const [schema] = await database.$queryRaw<
		Array<{ available: boolean }>
	>`SELECT to_regclass('"customerRecycleEntry"') IS NOT NULL AS available`;
	if (!schema?.available) return true;
	if (lockForEnqueue) await lockCustomerTaskSubjects(database, [target]);
	const [result] = await database.$queryRaw<Array<{ recycled: boolean }>>`
		SELECT EXISTS (
			SELECT 1 FROM "customerRecycleEntry" r
			WHERE r."companyId" = ${target.companyId ?? null}
			OR EXISTS (SELECT 1 FROM contact c WHERE c.id = ${target.contactId ?? null} AND c."companyId" = r."companyId")
			OR EXISTS (SELECT 1 FROM deal d WHERE d.id = ${target.dealId ?? null} AND d."companyId" = r."companyId")
			OR EXISTS (
				SELECT 1 FROM "emailThread" e
				LEFT JOIN contact c ON c.id = e."contactId"
				LEFT JOIN deal d ON d.id = e."dealId"
				WHERE e.id = ${target.emailThreadId ?? null}
				AND (e."companyId" = r."companyId" OR c."companyId" = r."companyId" OR d."companyId" = r."companyId")
			)
		) AS recycled
	`;
	return result?.recycled === false;
}
