import { mailReader, mailTaskReader } from "./mail-identity";
import { type Preamble, sessionPreamble } from "./preamble";
import { withReadAccess } from "./read-access";

type ContextSession = Parameters<typeof mailReader>[0];

export function sessionBudget(session: ContextSession): number | null {
	return asNumber(session.auth.current?.attributes?.budget);
}

export async function sessionContext(
	session: ContextSession,
): Promise<Preamble> {
	const attributes = session.auth.current?.attributes ?? {};
	const kind = asString(attributes.taskKind);

	return withReadAccess(session, async () =>
		sessionPreamble(
			{
				contactId: asString(attributes.contactId),
				companyId: asString(attributes.companyId),
				dealId: asString(attributes.dealId),
				emailThreadId: asString(attributes.emailThreadId),
			},
			{
				dispatched: Boolean(kind),
				kind,
				reason: asString(attributes.reason),
				budget: sessionBudget(session),
				allowCreate: asBoolean(attributes.allowCreate),
				mailUserId:
					(await mailReader(session)) ?? (await mailTaskReader(session)),
			},
		),
	);
}

function asString(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
	const parsed = typeof value === "string" ? Number(value) : value;
	return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

function asBoolean(value: unknown): boolean {
	return value === true || value === "true";
}
