import { db } from "@crm/db";
import {
	assertStoredContactDuplicateAllowed,
	CustomerDuplicateRejectedError,
	CustomerDuplicateScopeError,
	readCustomerDuplicateScope,
} from "@crm/db/customer-duplicate-check";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { assertAgentWrite } from "../lib/access";
import { sensitiveWrite } from "../lib/approval";
import { writeTimelineNote } from "../lib/crm";
import { lastEmployerChange } from "../lib/facts";
import { focusOn } from "../lib/focus";

export default defineTool({
	description:
		"Raise a job change on a contact's timeline and task their owner. Reads the change from the facts already recorded; call it after recording a new employer.",
	inputSchema: z.object({
		contactId: z.string(),
		moveToCompanyId: z
			.string()
			.optional()
			.describe(
				"Only when the new employer is already a company in the CRM and a person has approved the move.",
			),
	}),
	approval: sensitiveWrite(
		"Raise the change without `moveToCompanyId` — the alert lands on the timeline and their owner decides whether to move them.",
	),
	async execute({ contactId, moveToCompanyId }, ctx) {
		await assertAgentWrite(ctx.session, {
			contactId,
			companyId: moveToCompanyId,
		});
		focusOn({ contactId });

		return recordJobChange({ contactId, moveToCompanyId }, ctx.session);
	},
});

export async function recordJobChange(
	{
		contactId,
		moveToCompanyId,
	}: { contactId: string; moveToCompanyId?: string },
	session: Parameters<typeof assertAgentWrite>[0],
) {
	try {
		return await db.$transaction(
			async (tx) => {
				await readCustomerDuplicateScope(tx);
				await assertAgentWrite(
					session,
					{ contactId, companyId: moveToCompanyId },
					tx,
				);
				const change = await lastEmployerChange(contactId, tx);
				if (!change) {
					return {
						raised: false as const,
						reason: "No employer change on the facts for this contact.",
					};
				}

				const contact = await tx.contact.findUnique({
					where: { id: contactId },
					select: {
						firstName: true,
						lastName: true,
						ownerId: true,
						companyId: true,
					},
				});
				if (!contact)
					return { raised: false as const, reason: "No such contact." };

				const name = [contact.firstName, contact.lastName]
					.filter(Boolean)
					.join(" ");

				await writeTimelineNote(
					contactId,
					`${name} has moved to ${change.to}`,
					[
						`${name} appears to have left ${change.from} for ${change.to}.`,
						change.sourceUrl ?? "",
						"",
						"Worth a conversation either way: a champion in a new seat is the",
						"warmest introduction there is, and their replacement at the old",
						"account is a relationship nobody owns yet.",
					]
						.filter(Boolean)
						.join("\n"),
					{ source: "job-change", from: change.from, to: change.to },
					tx,
				);

				if (moveToCompanyId) {
					await tx.contact.update({
						where: { id: contactId },
						data: { companyId: moveToCompanyId },
					});
					if (moveToCompanyId !== contact.companyId)
						await assertStoredContactDuplicateAllowed(tx, contactId);
				}

				return {
					raised: true as const,
					from: change.from,
					to: change.to,
					moved: Boolean(moveToCompanyId),
					ownerNotified: contact.ownerId !== null,
				};
			},
			{ isolationLevel: "Serializable" },
		);
	} catch (error) {
		if (
			!(error instanceof CustomerDuplicateRejectedError) &&
			!(error instanceof CustomerDuplicateScopeError)
		)
			throw error;
		return { raised: false as const, reason: error.message };
	}
}
