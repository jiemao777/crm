import type { Prisma } from "@crm/db";

const legacyFields = {
	id: true,
	product: true,
	variant: true,
	quantity: true,
	status: true,
	notes: true,
	shipTo: true,
	courier: true,
	trackingNo: true,
	shippedAt: true,
	deliveredAt: true,
	customerFeedback: true,
	feedbackDate: true,
} satisfies Prisma.SampleSelect;

export async function syncLegacySampleRevision(
	tx: Prisma.TransactionClient,
	sampleId: string,
	userId: string,
) {
	const { id, ...fields } = await tx.sample.findUniqueOrThrow({
		where: { id: sampleId },
		select: legacyFields,
	});
	const current = await tx.sampleRevision.findFirst({
		where: { sampleId },
		orderBy: { version: "desc" },
		select: { id: true, status: true },
	});
	const confirmation =
		fields.status === "APPROVED" && current?.status !== "APPROVED"
			? { confirmedById: userId, confirmedAt: new Date() }
			: {};
	const revision = current
		? await tx.sampleRevision.update({
				where: { id: current.id },
				data: { ...fields, ...confirmation },
				select: { id: true },
			})
		: await tx.sampleRevision.create({
				data: { sampleId, version: 1, ...fields, ...confirmation },
				select: { id: true },
			});
	await tx.sampleItem.updateMany({
		where: { sampleId: id, revisionId: null },
		data: { revisionId: revision.id },
	});
}
