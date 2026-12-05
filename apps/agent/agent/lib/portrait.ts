import { db } from "@crm/db";
import { blobEnabled, isMirrored, mirror } from "@crm/db/blob";
import { assertAgentWrite } from "./access";
import { findPortrait, type PortraitSource } from "./portrait-sources";

export type PortraitResult = {
	stored: boolean;
	imageUrl: string | null;
	source?: PortraitSource;
	reason?: string;
};

export async function storePortrait({
	contactId,
	sourceUrl,
	verified,
	force = false,
	taskId,
}: {
	contactId: string;
	sourceUrl: string | null;
	verified: boolean;
	force?: boolean;
	taskId?: string;
}): Promise<PortraitResult> {
	if (!sourceUrl) {
		return {
			stored: false,
			imageUrl: null,
			reason: "No photo on the profile.",
		};
	}

	if (!verified) {
		return {
			stored: false,
			imageUrl: null,
			reason:
				"The profile was not established to be this person, so its photo is not theirs to use.",
		};
	}

	if (!blobEnabled()) {
		return {
			stored: false,
			imageUrl: null,
			reason:
				"This install has no BLOB_READ_WRITE_TOKEN, so there is nowhere to keep a copy. " +
				"The source URL expires within weeks and is never stored. Retrying will not help.",
		};
	}

	const contact = await db.contact.findUnique({
		where: { id: contactId },
		select: { imageUrl: true },
	});

	if (!contact) {
		return { stored: false, imageUrl: null, reason: "No such contact." };
	}

	if (!force && isMirrored(contact.imageUrl)) {
		return {
			stored: false,
			imageUrl: contact.imageUrl,
			reason: "They already have a photo.",
		};
	}

	const stored = await mirror(sourceUrl, `contacts/${contactId}`);

	if (!stored) {
		return {
			stored: false,
			imageUrl: contact.imageUrl,
			reason: "The photo could not be fetched. The record is unchanged.",
		};
	}

	if (stored === contact.imageUrl) {
		return { stored: false, imageUrl: stored, reason: "Unchanged." };
	}

	return persistPortrait({
		contactId,
		imageUrl: stored,
		previousImageUrl: contact.imageUrl,
		taskId,
	});
}

export async function persistPortrait(input: {
	contactId: string;
	imageUrl: string;
	previousImageUrl: string | null;
	taskId?: string;
}): Promise<PortraitResult> {
	return db.$transaction(async (tx) => {
		if (input.taskId)
			await assertAgentWrite(
				{
					auth: {
						current: {
							principalType: "service",
							attributes: { taskId: input.taskId },
						},
					},
				},
				{ contactId: input.contactId },
				tx,
			);
		const result = await tx.contact.updateMany({
			where: { id: input.contactId, imageUrl: input.previousImageUrl },
			data: { imageUrl: input.imageUrl },
		});
		if (result.count === 1) return { stored: true, imageUrl: input.imageUrl };
		const current = await tx.contact.findUnique({
			where: { id: input.contactId },
			select: { imageUrl: true },
		});
		return {
			stored: false,
			imageUrl: current?.imageUrl ?? null,
			reason: "The contact photo changed while the image was being fetched.",
		};
	});
}

export async function runPortrait({
	contactId,
	spend,
	force = false,
	taskId,
}: {
	contactId: string;
	spend: (units?: number) => { ok: boolean; reason?: string };
	force?: boolean;
	taskId?: string;
}): Promise<PortraitResult> {
	if (!blobEnabled()) {
		return {
			stored: false,
			imageUrl: null,
			reason:
				"This install has no BLOB_READ_WRITE_TOKEN, so there is nowhere to keep a copy. Retrying will not help.",
		};
	}

	const contact = await db.contact.findUnique({
		where: { id: contactId },
		select: {
			id: true,
			firstName: true,
			lastName: true,
			imageUrl: true,
			linkedinUrl: true,
			githubUrl: true,
			company: { select: { name: true, domain: true } },
		},
	});

	if (!contact) {
		return { stored: false, imageUrl: null, reason: "No such contact." };
	}

	if (!force && contact.imageUrl) {
		return {
			stored: false,
			imageUrl: contact.imageUrl,
			reason: "They already have a photo.",
		};
	}

	const found = await findPortrait(
		{
			id: contact.id,
			name:
				[contact.firstName, contact.lastName].filter(Boolean).join(" ") || null,
			linkedinUrl: contact.linkedinUrl,
			githubUrl: contact.githubUrl,
			companyName: contact.company?.name ?? null,
			companyDomain: contact.company?.domain ?? null,
		},
		spend,
	);

	if (!found.found) {
		return {
			stored: false,
			imageUrl: contact.imageUrl,
			reason:
				found.reason ??
				(found.tried.length > 0
					? `No picture found. Tried: ${found.tried.join("; ")}.`
					: "Nothing on this contact points at a picture — no LinkedIn or GitHub profile, and no company website."),
		};
	}

	const result = await storePortrait({
		contactId,
		sourceUrl: found.candidate.url,
		verified: true,
		force,
		taskId,
	});

	return { ...result, source: found.candidate.source };
}
