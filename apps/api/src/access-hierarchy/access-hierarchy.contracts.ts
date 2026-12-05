import { z } from "zod";

const id = z.string().min(1).max(100);
const presetId = z.enum([
	"access-mail-reader",
	"access-mail-writer",
	"access-mail-operator",
]);
export const saveDepartmentInput = z
	.object({
		id: id.optional(),
		name: z.string().trim().min(1).max(80),
		parentId: id.nullable(),
		expectedVersion: z.number().int().nonnegative().nullable(),
	})
	.strict();
export const removeDepartmentInput = z
	.object({ id, expectedVersion: z.number().int().nonnegative() })
	.strict();
export const presetPreviewInput = z
	.object({ templateIds: z.array(presetId).min(1).max(3) })
	.strict();
export const applyMailPresetsInput = presetPreviewInput
	.extend({
		fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
		expectedPolicyVersion: z.number().int().nonnegative(),
		confirmUnassigned: z.literal(true),
	})
	.strict();
