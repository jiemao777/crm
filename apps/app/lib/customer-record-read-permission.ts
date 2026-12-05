import type { RouterOutputs } from "./trpc/types";

export function customerRecordReadPermission(
	permission: RouterOutputs["access"]["me"] | undefined,
) {
	if (!permission) return permission;
	const readableGrant = (grant: (typeof permission.grants)[number]) =>
		!(
			grant.resource === "company" &&
			["update", "cancel_following", "remove_follower", "share"].includes(
				grant.action,
			)
		) &&
		!(
			grant.resource === "followup" &&
			["create", "update", "delete"].includes(grant.action)
		);
	return {
		...permission,
		grants: permission.grants.filter(readableGrant),
		roles: permission.roles.map((role) => ({
			...role,
			grants: role.grants.filter(readableGrant),
		})),
	};
}
