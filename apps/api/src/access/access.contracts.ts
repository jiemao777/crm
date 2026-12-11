import {
	ACCESS_ACTIONS,
	ACCESS_RESOURCES,
	ACCESS_SCOPES,
	validGrant,
} from "@crm/db/access-policy";
import { z } from "zod";

export const accessGrantInput = z
	.object({
		resource: z.enum(ACCESS_RESOURCES),
		action: z.enum(ACCESS_ACTIONS),
		scope: z.enum(ACCESS_SCOPES),
	})
	.refine(validGrant, { message: "Invalid permission grant" });
export const accessRoleInput = z.object({
	id: z.string().optional(),
	name: z.string().trim().min(1).max(80),
	grants: z.array(accessGrantInput).max(100),
	version: z.number().int().nonnegative(),
});
export const accessAssignmentInput = z.object({
	userId: z.string().min(1),
	roleIds: z.array(z.string()).max(30),
	teamIds: z.array(z.string()).max(30),
	managedTeamIds: z.array(z.string().min(1)).max(30).optional(),
	version: z.number().int().nonnegative(),
});
export const accessTeamInput = z.object({
	name: z.string().trim().min(1).max(80),
});
export const accessDisableInput = z.object({
	userId: z.string().min(1),
	disabled: z.boolean(),
});
export const accessUserInput = z.object({ userId: z.string().min(1) });
export const accessMailboxInput = z.object({
	ownerId: z.string().min(1),
	recipientId: z.string().min(1),
	canRead: z.boolean(),
	canSend: z.boolean(),
	canDownload: z.boolean(),
	version: z.number().int().nonnegative(),
});
export const accessSenderInput = z.object({
	draftId: z.string().min(1),
	ownerId: z.string().min(1),
	contentVersion: z.string().regex(/^[a-f0-9]{64}$/),
});
export const accessRecordShareInput = z.object({
	resource: z.enum(["company", "contact", "followup"]),
	recordId: z.string().min(1),
	userId: z.string().min(1),
	shared: z.boolean(),
});
export const accessPolicyInput = z.object({
	enabled: z.boolean(),
	fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
	version: z.number().int().nonnegative(),
});
export const accessPreviewInput = z
	.object({
		cursor: z.string().min(1).max(300).optional(),
		limit: z.number().int().min(1).max(50).default(25),
	})
	.strict()
	.optional();
export const accessMailImpactInput = z
	.object({
		fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
		userId: z.string().min(1).max(100),
		cursor: z.string().min(1).max(300).optional(),
		limit: z.number().int().min(1).max(50).default(25),
	})
	.strict();
export const accessInviteInput = z.object({
	email: z.email(),
	roleIds: z.array(z.string()).min(1).max(30),
	teamIds: z.array(z.string()).max(30),
});

export const accessRecordInput = z.object({
	resource: z.enum(["company", "contact"]),
	recordId: z.string().min(1),
});

const accountPassword = z.string().min(8).max(128);

const accountName = z.string().trim().min(1).max(100);
export const accessRenameAccountInput = accessUserInput.extend({
	name: accountName,
});
export const accessRoleVersionInput = accessRoleInput
	.pick({ version: true })
	.extend({ id: z.string().min(1) });
export const accessRoleVisibilityInput = accessRoleVersionInput.extend({
	hidden: z.boolean(),
});

export const accessCreateAccountInput = z.object({
	email: z.email().max(254),
	name: accountName,
	password: accountPassword,
	roleIds: z.array(z.string()).max(30),
	teamIds: z.array(z.string()).max(30),
});

export const accessResetPasswordInput = z.object({
	userId: z.string().min(1).max(100),
	password: accountPassword,
});
