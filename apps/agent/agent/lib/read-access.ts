import { AsyncLocalStorage } from "node:async_hooks";
import { type Db, db } from "@crm/db";
import {
	type DatabaseAccessContext,
	scopedDatabase,
} from "@crm/db/access-database";
import { activeAccessMember, recordAccessScope } from "@crm/db/access-runtime";
import { mailActivityScope, readableMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { mailReader, mailTaskReader } from "./mail-identity";

const storage = new AsyncLocalStorage<DatabaseAccessContext>();
export const readDatabase: Db = scopedDatabase(db, () => storage.getStore());

type Session = Parameters<typeof mailReader>[0];
export async function withReadAccess<T>(
	session: Session,
	operation: () => Promise<T>,
): Promise<T> {
	const auth = session.auth.current;
	const userId =
		auth?.principalType === "user"
			? auth.principalId
			: typeof auth?.attributes?.userId === "string"
				? auth.attributes.userId
				: undefined;
	if (!userId) return operation();
	if (!(await activeAccessMember(db, userId)))
		throw new Error("当前账号已停用或不属于工作区");
	const policy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	if (!policy?.enabled) return operation();
	const [company, contact, activity, reader] = await Promise.all([
		recordAccessScope(db, userId, "company"),
		recordAccessScope(db, userId, "contact"),
		recordAccessScope(db, userId, "followup"),
		mailReader(session).then(
			async (id) => id ?? (await mailTaskReader(session)),
		),
	]);
	const messages = readableMailMessages(reader);
	const scopes: DatabaseAccessContext["scopes"] = {
		Company: company,
		Contact: contact,
		CompanyEnrichment: { company: { is: company } },
		ContactBrief: { contact: { is: contact } },
		ContactFact: { contact: { is: contact } },
		Deal: { company: { is: company } },
		DealContact: {
			AND: [
				{ deal: { company: { is: company } } },
				{ contact: { is: contact } },
			],
		},
		Activity: { AND: [activity, mailActivityScope(messages)] },
		EmailMessage: messages,
		EmailThread: { messages: { some: messages } },
		EmailAttachment: { message: { is: messages } },
		CalendarEvent: {
			OR: [{ syncedByUserId: userId }, { syncs: { some: { userId } } }],
		},
	};
	return storage.run({ scopes }, operation);
}
