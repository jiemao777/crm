import type { AccessAction, AccessGrant } from "@crm/db/access-policy";
import { grantScopes, RESOURCE_ACTIONS } from "@crm/db/access-policy";

export type InventoryPrincipal = {
	userId: string;
	name: string;
	email: string;
	systemRole: string;
	disabled: boolean;
	active: boolean;
	assignmentVersion: number;
	configuredRoles: { id: string; name: string; version: number }[];
	configuredDepartments: {
		id: string;
		name: string;
		parentId: string | null;
		version: number;
	}[];
	missingRoleIds: string[];
	missingDepartmentIds: string[];
	configuredMailGrants: AccessGrant[];
};

export function inventoryMailActions(
	principal: InventoryPrincipal,
	policyEnabled: boolean,
) {
	return RESOURCE_ACTIONS.mail.map((action) => {
		const roleAllowed =
			grantScopes(principal.configuredMailGrants, "mail", action).length > 0;
		const systemAllowed =
			principal.systemRole === "owner" || principal.systemRole === "admin";
		const allowed =
			principal.active && (!policyEnabled || systemAllowed || roleAllowed);
		return {
			action,
			allowed,
			source: !principal.active
				? ("INACTIVE" as const)
				: !policyEnabled
					? ("COMPATIBILITY" as const)
					: systemAllowed
						? ("SYSTEM_ROLE" as const)
						: roleAllowed
							? ("BUSINESS_ROLE" as const)
							: ("NONE" as const),
			scopes: systemAllowed
				? [
						...new Set([
							"own" as const,
							...grantScopes(principal.configuredMailGrants, "mail", action),
						]),
					]
				: grantScopes(principal.configuredMailGrants, "mail", action),
		};
	});
}

export function inventoryCapabilities(
	principal: InventoryPrincipal | undefined,
	policyEnabled: boolean,
	ownerActive: boolean,
	flags: { canRead: boolean; canSend: boolean; canDownload: boolean },
	sendingAvailable: boolean,
) {
	const allowed = (action: AccessAction) =>
		!!principal &&
		ownerActive &&
		inventoryMailActions(principal, policyEnabled).some(
			(row) => row.action === action && row.allowed,
		);
	return {
		canRead: allowed("read") && flags.canRead,
		canSend: allowed("send") && flags.canSend && sendingAvailable,
		canDownload: allowed("download") && flags.canRead && flags.canDownload,
	};
}
