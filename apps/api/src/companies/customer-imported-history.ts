import { ActivityType, type Prisma } from "@crm/db";

export function importedPoolDateUnknown(value: Prisma.JsonValue): boolean {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const migration = value.okkiMigration;
	return (
		!!migration &&
		typeof migration === "object" &&
		!Array.isArray(migration) &&
		migration.publicDateStatus === "source_unknown_target_admission_only"
	);
}

export function importedHistoryWhere(
	companyId: string,
	canReadFollowups: boolean,
	canReadMail: boolean,
): Prisma.ActivityWhereInput {
	return {
		companyId,
		company: { is: { id: companyId, poolState: "PUBLIC" } },
		emailThreadId: null,
		dealId: null,
		meta: { path: ["okkiMigration", "sourceKey"], string_contains: ":" },
		type: {
			in: [
				...(canReadFollowups
					? [ActivityType.NOTE, ActivityType.CALL, ActivityType.MEETING]
					: []),
				...(canReadMail ? [ActivityType.EMAIL] : []),
			],
		},
		AND: [
			{ OR: [{ contactId: null }, { contact: { is: { companyId } } }] },
			{
				linkedContacts: {
					none: { contact: { companyId: { not: companyId } } },
				},
			},
		],
	};
}
