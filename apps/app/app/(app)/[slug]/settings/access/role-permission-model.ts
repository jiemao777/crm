import {
	type AccessGrant,
	type AccessScope,
	RESOURCE_ACTIONS,
	validGrant,
} from "@crm/db/access-policy";

export function permissionScopes(
	grants: AccessGrant[],
	resource: AccessGrant["resource"],
	action: AccessGrant["action"],
) {
	return grants
		.filter((grant) => grant.resource === resource && grant.action === action)
		.map((grant) => grant.scope);
}

export function togglePermission(
	grants: AccessGrant[],
	resource: AccessGrant["resource"],
	action: AccessGrant["action"],
	checked: boolean,
	scope: AccessScope,
) {
	const partner = resource === "supplier" || resource === "logistics";
	if (!checked)
		return grants.filter(
			(grant) =>
				grant.resource !== resource ||
				(grant.action !== action &&
					!(partner && action === "read" && grant.action === "approve")),
		);
	if (
		partner &&
		action === "approve" &&
		!permissionScopes(grants, resource, "read").length
	) {
		grants = [...grants, { resource, action: "read", scope: "all" }];
	}
	if (permissionScopes(grants, resource, action).length) return grants;
	const grant = { resource, action, scope };
	return [
		...grants,
		validGrant(grant)
			? grant
			: validGrant({ resource, action, scope: "own" })
				? { resource, action, scope: "own" as const }
				: { resource, action, scope: "all" as const },
	];
}

export function roleMembership(
	roleIds: string[],
	roleId: string,
	selected: boolean,
) {
	return selected
		? [...new Set([...roleIds, roleId])]
		: roleIds.filter((id) => id !== roleId);
}

export function moduleSelection(
	grants: AccessGrant[],
	resource: AccessGrant["resource"],
	actions = RESOURCE_ACTIONS[resource],
): boolean | "indeterminate" {
	const count = actions.filter(
		(action) => permissionScopes(grants, resource, action).length > 0,
	).length;
	return count === actions.length ? true : count > 0 ? "indeterminate" : false;
}

export function togglePermissionModule(
	grants: AccessGrant[],
	resource: AccessGrant["resource"],
	checked: boolean,
	scope: AccessScope,
	actions = RESOURCE_ACTIONS[resource],
) {
	return actions.reduce(
		(result, action) =>
			togglePermission(result, resource, action, checked, scope),
		grants,
	);
}
