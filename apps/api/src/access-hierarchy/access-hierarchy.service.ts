import { createHash } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { requireWorkspaceAdmin } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	MAIL_ROLE_PRESETS,
	sameMailGrants,
	validateDepartmentTree,
} from "./access-hierarchy.logic";

type Client = Prisma.TransactionClient;
type Selection = { templateIds: string[] };

@Injectable()
export class AccessHierarchyService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async departments(actorId: string) {
		await requireWorkspaceAdmin(this.db, actorId);
		const rows = await this.db.accessTeam.findMany({
			orderBy: [{ name: "asc" }, { id: "asc" }],
		});
		const members = await this.db.accessMember.findMany({
			select: { userId: true, teamIds: true, managedTeamIds: true },
		});
		const invitations = await this.db.accessInvitation.findMany({
			where: { acceptedAt: null, expiresAt: { gt: new Date() } },
			select: { teamIds: true },
		});
		const depths = validateDepartmentTree(rows);
		return rows.map((row) => ({
			id: row.id,
			name: row.name,
			parentId: row.parentId,
			version: row.version,
			depth: depths.get(row.id) ?? 0,
			supervisorCount: members.filter((member) =>
				member.managedTeamIds.includes(row.id),
			).length,
			directMemberCount: members.filter((member) =>
				member.teamIds.includes(row.id),
			).length,
			pendingInvitationCount: invitations.filter((invitation) =>
				invitation.teamIds.includes(row.id),
			).length,
		}));
	}
	async saveDepartment(
		input: {
			id?: string;
			name: string;
			parentId: string | null;
			expectedVersion: number | null;
		},
		actorId: string,
	) {
		return this.db.$transaction(async (tx) => {
			await this.lockPolicy(tx, actorId);
			const before = input.id
				? await tx.accessTeam.findUnique({ where: { id: input.id } })
				: null;
			if (input.id && !before)
				throw new NotFoundException("Department not found.");
			if ((before?.version ?? null) !== input.expectedVersion)
				throw new ConflictException(
					"Department changed. Reload before saving.",
				);
			const rows = await tx.accessTeam.findMany();
			if (rows.some((row) => row.name === input.name && row.id !== input.id))
				throw new ConflictException(
					"A department with this name already exists.",
				);
			const proposedId = before?.id ?? "__new_department__";
			this.validateTree([
				...rows.filter((row) => row.id !== before?.id),
				{ id: proposedId, name: input.name, parentId: input.parentId },
			]);
			const after = before
				? await tx.accessTeam.update({
						where: { id: before.id, version: input.expectedVersion ?? 0 },
						data: {
							name: input.name,
							parentId: input.parentId,
							version: { increment: 1 },
						},
					})
				: await tx.accessTeam.create({
						data: { name: input.name, parentId: input.parentId },
					});
			await this.bumpPolicy(tx);
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "department.save",
					targetId: after.id,
					...(before
						? {
								before: {
									name: before.name,
									parentId: before.parentId,
									version: before.version,
								},
							}
						: {}),
					after: {
						name: after.name,
						parentId: after.parentId,
						version: after.version,
						assignmentsChanged: false,
						inheritedPermissions: false,
					},
				},
			});
			return {
				id: after.id,
				name: after.name,
				parentId: after.parentId,
				version: after.version,
			};
		});
	}
	async removeDepartment(
		input: { id: string; expectedVersion: number },
		actorId: string,
	) {
		return this.db.$transaction(async (tx) => {
			await this.lockPolicy(tx, actorId);
			const before = await tx.accessTeam.findUnique({
				where: { id: input.id },
			});
			if (!before) throw new NotFoundException("Department not found.");
			if (before.version !== input.expectedVersion)
				throw new ConflictException(
					"Department changed. Reload before removing it.",
				);
			if (await tx.accessTeam.count({ where: { parentId: input.id } }))
				throw new BadRequestException(
					"Move or remove the child departments first.",
				);
			if (
				await tx.accessMember.count({
					where: {
						OR: [
							{ teamIds: { has: input.id } },
							{ managedTeamIds: { has: input.id } },
						],
					},
				})
			)
				throw new BadRequestException(
					"Remove the department from member assignments first.",
				);
			if (
				await tx.accessInvitation.count({
					where: {
						teamIds: { has: input.id },
						acceptedAt: null,
						expiresAt: { gt: new Date() },
					},
				})
			)
				throw new BadRequestException(
					"Remove the department from pending invitations first.",
				);
			await tx.accessTeam.delete({
				where: { id: input.id, version: input.expectedVersion },
			});
			await this.bumpPolicy(tx);
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "department.remove",
					targetId: input.id,
					before: {
						name: before.name,
						parentId: before.parentId,
						version: before.version,
					},
					after: { removed: true, assignmentsChanged: false },
				},
			});
			return { removed: true };
		});
	}
	async presets(actorId: string) {
		await requireWorkspaceAdmin(this.db, actorId);
		return MAIL_ROLE_PRESETS;
	}
	async preview(input: Selection, actorId: string, client: Client = this.db) {
		await requireWorkspaceAdmin(client, actorId);
		const snapshot = await this.snapshot(client);
		const selected = [...new Set(input.templateIds)].sort();
		if (
			!selected.length ||
			selected.some(
				(id) => !MAIL_ROLE_PRESETS.some((preset) => preset.id === id),
			)
		)
			throw new BadRequestException("Select a supported mail role preset.");
		const roles = selected.map((id) => {
			const preset = MAIL_ROLE_PRESETS.find((preset) => preset.id === id);
			if (!preset) throw new BadRequestException("Unknown mail role preset.");
			const current = snapshot.roles.find((role) => role.id === id);
			const nameConflict = snapshot.roles.some(
				(role) => role.id !== id && role.name === preset.name,
			);
			const danglingAssignment =
				!current &&
				(snapshot.assignments.some((member) => member.roleIds.includes(id)) ||
					snapshot.invitations.some(
						(invitation) =>
							invitation.acceptedAt === null && invitation.roleIds.includes(id),
					));
			const blocked =
				nameConflict ||
				danglingAssignment ||
				Boolean(
					current &&
						(current.name !== preset.name ||
							!sameMailGrants(current.grants, preset.grants)),
				);
			return {
				id: preset.id,
				name: preset.name,
				grants: preset.grants,
				existing: Boolean(current),
				blocked,
				reason: nameConflict
					? "A different role already uses this name."
					: danglingAssignment
						? "This missing role id is already referenced by a member or invitation."
						: current && blocked
							? "The existing role differs from this preset and will not be overwritten."
							: null,
			};
		});
		return {
			fingerprint: createHash("sha256")
				.update(
					JSON.stringify({ selected, snapshot, presets: MAIL_ROLE_PRESETS }),
				)
				.digest("hex"),
			policyVersion: snapshot.policy.version,
			policyEnabled: snapshot.policy.enabled,
			roles,
			newRoleCount: roles.filter((role) => !role.existing && !role.blocked)
				.length,
			blocked: roles.some((role) => role.blocked),
			assignmentsChanged: 0,
			mailboxGrantsChanged: 0,
			departmentPermissionsInherited: false,
		};
	}
	async apply(
		input: Selection & {
			fingerprint: string;
			expectedPolicyVersion: number;
			confirmUnassigned: true;
		},
		actorId: string,
	) {
		return this.db.$transaction(async (tx) => {
			await this.lockPolicy(tx, actorId);
			const preview = await this.preview(input, actorId, tx);
			if (
				preview.fingerprint !== input.fingerprint ||
				preview.policyVersion !== input.expectedPolicyVersion
			)
				throw new ConflictException(
					"The permission configuration changed. Preview the presets again.",
				);
			if (!input.confirmUnassigned || preview.blocked)
				throw new BadRequestException(
					"Resolve the preview conflicts before installing presets.",
				);
			const created: string[] = [];
			for (const role of preview.roles)
				if (!role.existing) {
					await tx.accessRole.create({
						data: { id: role.id, name: role.name, grants: role.grants },
					});
					created.push(role.id);
				}
			if (created.length) await this.bumpPolicy(tx);
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "mail.rolePresets.install",
					targetId: WORKSPACE_ID,
					before: {
						fingerprint: preview.fingerprint,
						policyVersion: preview.policyVersion,
						policyEnabled: preview.policyEnabled,
					},
					after: {
						createdRoleIds: created,
						reusedRoleIds: preview.roles
							.filter((role) => role.existing)
							.map((role) => role.id),
						assignedUsers: [],
						mailboxGrantsChanged: 0,
						policyEnabled: preview.policyEnabled,
					},
				},
			});
			return {
				createdRoleIds: created,
				reusedRoleIds: preview.roles
					.filter((role) => role.existing)
					.map((role) => role.id),
				assignmentsChanged: 0,
				mailboxGrantsChanged: 0,
			};
		});
	}
	private validateTree(nodes: Parameters<typeof validateDepartmentTree>[0]) {
		try {
			validateDepartmentTree(nodes);
		} catch (error) {
			throw new BadRequestException(
				error instanceof Error
					? error.message
					: "Invalid department hierarchy.",
			);
		}
	}
	private async lockPolicy(tx: Client, actorId: string) {
		await requireWorkspaceAdmin(tx, actorId);
		await tx.accessPolicy.upsert({
			where: { id: WORKSPACE_ID },
			create: { id: WORKSPACE_ID },
			update: {},
		});
		await tx.$queryRaw(
			Prisma.sql`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`,
		);
		await requireWorkspaceAdmin(tx, actorId);
	}
	private async bumpPolicy(tx: Client) {
		await tx.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: { version: { increment: 1 } },
		});
	}
	private async snapshot(client: Client) {
		const policy = await client.accessPolicy.findUnique({
			where: { id: WORKSPACE_ID },
			select: { enabled: true, version: true },
		});
		const roles = await client.accessRole.findMany({
			orderBy: { id: "asc" },
			select: { id: true, name: true, version: true, grants: true },
		});
		const departments = await client.accessTeam.findMany({
			orderBy: { id: "asc" },
			select: { id: true, name: true, parentId: true, version: true },
		});
		const assignments = await client.accessMember.findMany({
			orderBy: { userId: "asc" },
			select: {
				userId: true,
				roleIds: true,
				teamIds: true,
				managedTeamIds: true,
				version: true,
			},
		});
		const invitations = await client.accessInvitation.findMany({
			orderBy: { id: "asc" },
			select: {
				id: true,
				roleIds: true,
				teamIds: true,
				expiresAt: true,
				acceptedAt: true,
			},
		});
		return {
			policy: policy ?? { enabled: false, version: 0 },
			roles,
			departments,
			assignments,
			invitations,
		};
	}
}
