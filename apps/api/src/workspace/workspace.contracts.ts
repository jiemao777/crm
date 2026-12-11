import { WORKSPACE_ROLES } from "@crm/auth";
import { OPTIONAL_MENU_ITEMS } from "@crm/db/workspace";
import { z } from "zod";
import { listInput } from "../trpc/list-input";

export const memberListInput = listInput.extend({
	role: z.string().default("all"),
});

export type MemberListInput = z.infer<typeof memberListInput>;

export const updateWorkspaceInput = z.object({
	name: z.string().trim().min(1).max(120),
	website: z.string().trim().min(1).max(255),
});

export const setMemberRoleInput = z.object({
	memberId: z.string().min(1),
	role: z.enum(WORKSPACE_ROLES),
});

export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceInput>;
export type SetMemberRoleInput = z.infer<typeof setMemberRoleInput>;

export const setExternalAccessInput = z.object({
	memberId: z.string().min(1),
	enabled: z.boolean(),
});
export const setMenuItemsInput = z.object({
	items: z.array(z.enum(OPTIONAL_MENU_ITEMS)).max(OPTIONAL_MENU_ITEMS.length),
});
export type SetMenuItemsInput = z.infer<typeof setMenuItemsInput>;
export type SetExternalAccessInput = z.infer<typeof setExternalAccessInput>;
