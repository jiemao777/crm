export async function auditPilotItems(
	db,
	items,
	actor,
	recipient,
	account,
	batch,
	expectedPlan,
) {
	const rows = (
		await db.query(
			`WITH p AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS x("companyId" text,"threadId" text,"messageId" text,"sourceCopyId" text)) SELECT p."messageId",p."companyId",p."threadId",
 c.id IS NOT NULL AND c."ownerId"=$2 AND c."poolState"='PRIVATE' AND NOT EXISTS(SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId"=c.id) AS "customerValid",
 t.id IS NOT NULL AND t."companyId"=p."companyId" AS "threadValid",
 m.id IS NOT NULL AND m."threadId"=p."threadId" AND m."deletedAt" IS NULL AS "messageValid",
 s.id IS NOT NULL AND s."messageId"=p."messageId" AND s."userId"=$3 AND s."mailboxAccountId"=$4 AND s."providerDeletedAt" IS NULL AND (SELECT count(*) FROM "emailMessageSync" q WHERE q."messageId"=p."messageId" AND q."userId"=$3 AND q."mailboxAccountId"=$4 AND q."providerDeletedAt" IS NULL)=1 AS "sourceValid",
 EXISTS(SELECT 1 FROM "emailMessageSync" q WHERE q."messageId"=p."messageId" AND q."userId"=$2) AS "existingCopy",
 EXISTS(SELECT 1 FROM "mailDistribution" d WHERE d."messageId"=p."messageId" AND d."recipientId"=$2) AS "existingReceipt",
 EXISTS(SELECT 1 FROM "mailPersonalState" v WHERE v."messageId"=p."messageId" AND v."userId"=$2) AS "existingState",
 EXISTS(SELECT 1 FROM activity x WHERE x."emailThreadId"=p."threadId" AND x."companyId" IS NOT NULL AND x."companyId"<>p."companyId") AS "conflictingActivity"
 FROM p LEFT JOIN company c ON c.id=p."companyId" LEFT JOIN "emailThread" t ON t.id=p."threadId" LEFT JOIN "emailMessage" m ON m.id=p."messageId" LEFT JOIN "emailMessageSync" s ON s.id=p."sourceCopyId" ORDER BY p."messageId"`,
			[JSON.stringify(items), recipient, actor, account],
		)
	).rows;
	const ledger = (
		await db.query(
			`SELECT a."after", EXISTS(SELECT 1 FROM "accessAudit" r WHERE r.action='mail.distribute.pilot.rollback' AND r."targetId"=a."targetId") AS reverted, EXISTS(SELECT 1 FROM "mailDistribution" d JOIN "emailMessageSync" s ON s.id=a."after"->>'copyId' JOIN "mailPersonalState" v ON v."userId"=$2 AND v."messageId"=a."after"->>'messageId' WHERE d.id=a."after"->>'receiptId' AND d."actorId"=$1 AND d."recipientId"=$2 AND d."messageId"=a."after"->>'messageId' AND d."mailboxId" IS NULL AND s."messageId"=d."messageId" AND s."userId"=$2 AND s.source='crm-distribution') AS intact FROM "accessAudit" a WHERE a.action='mail.distribute.pilot' AND a."actorId"=$1 AND a."after"->>'batchId'=$3`,
			[actor, recipient, batch],
		)
	).rows;
	const byMessage = new Map();
	for (const entry of ledger) {
		const id = entry.after?.messageId;
		byMessage.set(id, [...(byMessage.get(id) ?? []), entry]);
	}
	let alreadyRecorded = 0;
	const invalid = rows.filter((x) => {
		const item = items.find((i) => i.messageId === x.messageId);
		const entries = byMessage.get(x.messageId) ?? [];
		const recorded =
			entries.length === 1 &&
			!entries[0].reverted &&
			entries[0].intact &&
			entries[0].after.planHash === expectedPlan &&
			Object.entries(item).every(([k, v]) => entries[0].after[k] === v) &&
			x.existingCopy &&
			x.existingReceipt &&
			x.existingState;
		if (recorded) alreadyRecorded++;
		return (
			!x.customerValid ||
			!x.threadValid ||
			!x.messageValid ||
			!x.sourceValid ||
			x.conflictingActivity ||
			(entries.length > 0 && !recorded) ||
			(!recorded && (x.existingCopy || x.existingReceipt || x.existingState))
		);
	});
	if (ledger.length !== alreadyRecorded)
		throw Error("Unexpected pilot ledger entries");
	return { rows, invalid, alreadyRecorded };
}
