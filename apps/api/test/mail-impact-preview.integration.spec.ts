import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { GMAIL_SCOPE } from "@crm/auth";
import { type Db, db, type Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import {
	accessMailImpactInput,
	accessPreviewInput,
} from "../src/access/access.contracts";
import { AccessService } from "../src/access/access.service";
import {
	accountCapabilities,
	assertMailboxAccount,
} from "../src/mail-accounts/mail-account-access";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const run = `mail-impact-${randomUUID()}`;
const owner = `${run}-owner`;
const admin = `${run}-admin`;
const reader = `${run}-reader`;
const sender = `${run}-sender`;
const noRole = `${run}-no-role`;
const disabled = `${run}-disabled`;
const colleague = `${run}-colleague`;
const outsider = `${run}-outsider`;
const users = [
	owner,
	admin,
	reader,
	sender,
	noRole,
	disabled,
	colleague,
	outsider,
];
const roleId = `${run}-role`;
const senderRole = `${run}-sender-role`;
const accountIds = Array.from(
	{ length: 8 },
	(_, index) => `${run}-account-${index}`,
);
const googleId = `${run}-google`;
const mailboxId = `${run}-zoho`;
const service = new AccessService(db);
let beforePolicy: Prisma.AccessPolicyGetPayload<object> | null = null;
let workspaceCreated = false;

function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error("Required fixture value missing.");
	return value;
}

function transactionHook(before: () => Promise<void>) {
	return new Proxy(db, {
		get(target, key, receiver) {
			if (key === "$transaction")
				return async (
					work: (tx: Prisma.TransactionClient) => Promise<unknown>,
					options?: unknown,
				) => {
					await before();
					return target.$transaction(work, options as never);
				};
			return Reflect.get(target, key, receiver);
		},
	}) as Db;
}

async function effects() {
	return JSON.stringify({
		policy: await db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
		roles: await db.accessRole.findMany({
			where: { id: { in: [roleId, senderRole] } },
			orderBy: { id: "asc" },
		}),
		assignments: await db.accessMember.findMany({
			where: { userId: { in: users } },
			orderBy: { userId: "asc" },
		}),
		accounts: await db.mailboxAccount.findMany({
			where: { id: { in: accountIds } },
			select: { id: true, enabled: true, version: true },
			orderBy: { id: "asc" },
		}),
		grants: await db.mailboxAccountGrant.findMany({
			where: { recipientId: { in: users } },
			orderBy: { id: "asc" },
		}),
		legacy: await db.accessMailboxGrant.findMany({
			where: { recipientId: { in: users } },
			orderBy: { id: "asc" },
		}),
		shares: await db.mailboxShare.findMany({
			where: { recipientId: { in: users } },
			orderBy: [{ ownerId: "asc" }, { recipientId: "asc" }],
		}),
		audits: await db.accessAudit.count({ where: { actorId: { in: users } } }),
	});
}

async function details(userId = reader, limit = 50) {
	const preview = await service.preview(owner);
	return service.mailImpact(owner, {
		fingerprint: preview.fingerprint,
		userId,
		limit,
	});
}

beforeAll(async () => {
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		workspaceCreated = true;
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Mail impact test",
				slug: "mail-impact-test",
				createdAt: new Date(),
			},
		});
	}
	beforePolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	await db.accessRole.create({
		data: {
			id: roleId,
			name: roleId,
			grants: ["read", "send", "download"].map((action) => ({
				resource: "mail",
				action,
				scope: "all",
			})),
		},
	});
	await db.accessRole.create({
		data: {
			id: senderRole,
			name: senderRole,
			grants: [{ resource: "mail", action: "send", scope: "own" }],
		},
	});
	for (const id of users) {
		await db.user.create({
			data: {
				id,
				name: id,
				email: `${id}@example.test`,
				...(id === disabled ? { disabledAt: new Date() } : {}),
			},
		});
		if (id !== outsider) {
			await db.member.create({
				data: {
					id: `membership-${id}`,
					userId: id,
					organizationId: WORKSPACE_ID,
					role: id === owner ? "owner" : id === admin ? "admin" : "member",
					createdAt: new Date(),
				},
			});
			await db.accessMember.create({
				data: {
					userId: id,
					roleIds: id === noRole ? [] : [id === sender ? senderRole : roleId],
				},
			});
		}
	}
	for (const [index, id] of accountIds.entries()) {
		await db.mailboxAccount.create({
			data: {
				id,
				userId:
					index < 2
						? reader
						: index === 6
							? disabled
							: index === 7
								? outsider
								: colleague,
				provider: index === 5 ? "GMAIL" : "ZOHO",
				email: `impact-${index}@example.test`,
				legacyDefault: [2, 3].includes(index),
				smtpHost: "smtp.example.test",
				encryptedPassword: "impact-credential-must-never-return",
			},
		});
	}
	await db.zohoMailbox.create({
		data: {
			id: mailboxId,
			userId: colleague,
			email: "linked-zoho@example.test",
			encryptedPassword: "zoho-secret-must-never-return",
		},
	});
	await db.mailboxAccount.update({
		where: { id: accountIds[4] },
		data: { legacyZohoMailboxId: mailboxId },
	});
	await db.zohoMailbox.create({
		data: {
			id: `${mailboxId}-unlinked`,
			userId: reader,
			email: "unlinked-zoho@example.test",
			encryptedPassword: "unlinked-secret-must-never-return",
		},
	});
	await db.account.create({
		data: {
			id: googleId,
			accountId: googleId,
			providerId: "google",
			userId: reader,
			scope: GMAIL_SCOPE,
			accessToken: "impact-token-must-never-return",
			refreshToken: "impact-refresh-must-never-return",
			createdAt: new Date(),
			updatedAt: new Date(),
		},
	});
	await db.accessMailboxGrant.create({
		data: {
			id: `${run}-legacy`,
			ownerId: colleague,
			recipientId: reader,
			canRead: true,
			canSend: true,
			canDownload: true,
		},
	});
	await db.mailboxShare.create({
		data: { ownerId: colleague, recipientId: reader },
	});
	for (const index of [3, 4, 5, 6, 7]) {
		await db.mailboxAccountGrant.create({
			data: {
				id: `${run}-grant-${index}`,
				mailboxAccountId: required(accountIds[index]),
				recipientId: reader,
				canRead: index !== 3,
				canSend: index !== 3,
				canDownload: index !== 3,
			},
		});
	}
	await db.mailboxAccountGrant.create({
		data: {
			id: `${run}-sender-grant`,
			mailboxAccountId: required(accountIds[4]),
			recipientId: sender,
			canRead: false,
			canSend: true,
			canDownload: true,
		},
	});
});

afterAll(async () => {
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.accessMailboxGrant.deleteMany({
		where: { OR: [{ ownerId: { in: users } }, { recipientId: { in: users } }] },
	});
	await db.mailboxAccount.deleteMany({ where: { id: { in: accountIds } } });
	await db.zohoMailbox.deleteMany({ where: { userId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({
		where: { id: { in: [roleId, senderRole] } },
	});
	if (beforePolicy)
		await db.accessPolicy.upsert({
			where: { id: WORKSPACE_ID },
			create: beforePolicy,
			update: beforePolicy,
		});
	else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	if (
		workspaceCreated &&
		!(await db.member.count({ where: { organizationId: WORKSPACE_ID } }))
	)
		await db.organization.deleteMany({ where: { id: WORKSPACE_ID } });
	expect(await db.user.count({ where: { id: { in: users } } })).toBe(0);
	expect(
		await db.accessRole.count({ where: { id: { in: [roleId, senderRole] } } }),
	).toBe(0);
	expect(
		await db.mailboxAccount.count({ where: { id: { in: accountIds } } }),
	).toBe(0);
	expect(
		await db.accessAudit.count({ where: { actorId: { in: users } } }),
	).toBe(0);
	expect(await db.account.count({ where: { id: googleId } })).toBe(0);
	expect(await db.zohoMailbox.count({ where: { userId: { in: users } } })).toBe(
		0,
	);
	expect(
		await db.accessPolicy.findUnique({
			where: { id: WORKSPACE_ID },
		}),
	).toEqual(beforePolicy);
});

describe("read-only mail policy impact preview", () => {
	it("preserves optional preview input, safe fields and complete read-only state", async () => {
		expect(accessPreviewInput.parse(undefined)).toBeUndefined();
		expect(accessPreviewInput.parse({})).toEqual({ limit: 25 });
		expect(() => accessPreviewInput.parse({ limit: 51 })).toThrow();
		expect(() =>
			accessMailImpactInput.parse({
				userId: reader,
				fingerprint: "x",
				limit: 25,
			}),
		).toThrow();
		const before = await effects();
		const preview = await service.preview(owner);
		const detail = await service.mailImpact(admin, {
			fingerprint: preview.fingerprint,
			userId: reader,
			limit: 50,
		});
		expect(preview.mailImpact.accountCoverage).toBe(
			"MAILBOX_ACCOUNT_RECORDS_ONLY",
		);
		expect(preview.mailImpact.historicalMessagesCompared).toBe(false);
		expect(preview.mailImpact.assignmentsChanged).toBe(0);
		expect(preview.mailImpact.mailboxGrantsChanged).toBe(0);
		expect(detail.legacyZohoMailboxCount).toBe(1);
		expect(detail.legacyGoogleIdentityCount).toBe(1);
		const serialized = JSON.stringify({ preview, detail });
		for (const value of [
			"encryptedPassword",
			"accessToken",
			"refreshToken",
			"credential-must-never-return",
			"secret-must-never-return",
			"token-must-never-return",
			"smtpHost",
			"body",
			"subject",
		])
			expect(serialized).not.toContain(value);
		expect(await effects()).toBe(before);
	});

	it("paginates members and candidate accounts without repeated or omitted records", async () => {
		let cursor: string | undefined;
		let fingerprint: string | undefined;
		const seen = new Set<string>();
		do {
			const preview = await service.preview(owner, { cursor, limit: 2 });
			if (fingerprint) expect(preview.fingerprint).toBe(fingerprint);
			fingerprint = preview.fingerprint;
			expect(preview.mailImpact.members.items.length).toBeLessThanOrEqual(2);
			for (const row of preview.mailImpact.members.items) {
				expect(seen.has(row.userId)).toBe(false);
				seen.add(row.userId);
			}
			cursor = preview.mailImpact.members.nextCursor ?? undefined;
		} while (cursor);
		for (const id of users.filter((id) => id !== outsider))
			expect(seen.has(id)).toBe(true);
		const accountSeen = new Set<string>();
		do {
			const detail = await service.mailImpact(owner, {
				fingerprint: required(fingerprint),
				userId: reader,
				cursor,
				limit: 2,
			});
			expect(detail.accounts.items.length).toBeLessThanOrEqual(2);
			for (const row of detail.accounts.items) {
				expect(accountSeen.has(row.id)).toBe(false);
				accountSeen.add(row.id);
			}
			cursor = detail.accounts.nextCursor ?? undefined;
		} while (cursor);
		expect([...accountSeen]).toEqual(accountIds);
		await expect(
			service.preview(owner, { cursor: "unknown", limit: 2 }),
		).rejects.toBeInstanceOf(BadRequestException);
		await expect(
			service.mailImpact(owner, {
				fingerprint: required(fingerprint),
				userId: reader,
				cursor: "unknown",
				limit: 2,
			}),
		).rejects.toBeInstanceOf(BadRequestException);
	});

	it("matches runtime capabilities in both policy modes while respecting explicit false grants", async () => {
		for (const enabled of [false, true]) {
			await db.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled },
			});
			const detail = await details();
			for (const item of detail.accounts.items) {
				const projected = enabled
					? item.granularCapabilities
					: item.compatibilityCapabilities;
				const account = await db.mailboxAccount.findUniqueOrThrow({
					where: { id: item.id },
				});
				if (![disabled, outsider].includes(account.userId))
					expect(projected).toEqual(
						await accountCapabilities(db, reader, account),
					);
			}
			const denied = required(
				detail.accounts.items.find((row) => row.id === accountIds[3]),
			);
			expect(denied.compatibilityCapabilities).toEqual({
				canRead: false,
				canSend: false,
				canDownload: false,
			});
			expect(denied.granularCapabilities).toEqual({
				canRead: false,
				canSend: false,
				canDownload: false,
			});
			expect(denied.precedence).toBe("ACCOUNT_OVERRIDES_LEGACY");
			await expect(
				assertMailboxAccount(db, reader, denied.id, "read"),
			).rejects.toBeInstanceOf(ForbiddenException);
		}
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: { enabled: true },
		});
	});

	it("separates send from read and refuses download without readable original content", async () => {
		const detail = await details(sender);
		const account = required(
			detail.accounts.items.find((row) => row.id === accountIds[4]),
		);
		expect(account.granularCapabilities).toEqual({
			canRead: false,
			canSend: true,
			canDownload: false,
		});
		expect(
			(await assertMailboxAccount(db, sender, account.id, "send")).id,
		).toBe(account.id);
		await expect(
			assertMailboxAccount(db, sender, account.id, "download"),
		).rejects.toBeInstanceOf(ForbiddenException);
		const noRoleDetail = await details(noRole);
		expect(
			noRoleDetail.member.mailActions.granular.every((row) => !row.allowed),
		).toBe(true);
		expect(noRoleDetail.accounts.items.length).toBe(0);
		const adminDetail = await details(admin);
		expect(adminDetail.accounts.items.length).toBe(0);
		expect(
			adminDetail.member.mailActions.granular.find(
				(row) => row.action === "read",
			)?.scopes,
		).toEqual(["own", "all"]);
	});

	it("blocks legacy owner sending after Zoho is bound to a nonlegacy account but preserves explicit account sending", async () => {
		const detail = await details();
		const fallback = required(
			detail.accounts.items.find((row) => row.id === accountIds[2]),
		);
		const explicit = required(
			detail.accounts.items.find((row) => row.id === accountIds[4]),
		);
		expect(fallback.granularSource).toBe("LEGACY_GRANT");
		expect(fallback.granularCapabilities).toEqual({
			canRead: true,
			canSend: false,
			canDownload: true,
		});
		await expect(
			assertMailboxAccount(db, reader, fallback.id, "send"),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(explicit.granularCapabilities.canSend).toBe(true);
		expect(
			(await assertMailboxAccount(db, reader, explicit.id, "send")).id,
		).toBe(explicit.id);
		await db.mailboxAccount.update({
			where: { id: accountIds[4] },
			data: { legacyDefault: true },
		});
		try {
			const next = await details();
			expect(
				next.accounts.items.find((row) => row.id === fallback.id)
					?.granularCapabilities.canSend,
			).toBe(true);
			expect(
				(await assertMailboxAccount(db, reader, fallback.id, "send")).id,
			).toBe(fallback.id);
		} finally {
			await db.mailboxAccount.update({
				where: { id: accountIds[4] },
				data: { legacyDefault: false },
			});
		}
	});

	it("reports inactive owners and members as incapable without hiding disabled members from the new paged projection", async () => {
		const detail = await details();
		for (const id of [accountIds[6], accountIds[7]]) {
			const account = required(
				detail.accounts.items.find((row) => row.id === id),
			);
			expect(account.compatibilityCapabilities).toEqual({
				canRead: false,
				canSend: false,
				canDownload: false,
			});
			expect(account.granularCapabilities).toEqual({
				canRead: false,
				canSend: false,
				canDownload: false,
			});
		}
		const inactive = await details(disabled);
		expect(inactive.member.active).toBe(false);
		expect(
			inactive.member.mailActions.compatibility.every((row) => !row.allowed),
		).toBe(true);
		expect(
			inactive.accounts.items.every(
				(row) =>
					!row.compatibilityCapabilities.canRead &&
					!row.granularCapabilities.canSend,
			),
		).toBe(true);
		const preview = await service.preview(owner);
		await expect(
			service.mailImpact(owner, {
				fingerprint: preview.fingerprint,
				userId: outsider,
				limit: 25,
			}),
		).rejects.toBeInstanceOf(NotFoundException);
	});

	it("fingerprints credential availability without returning credentials and rejects stale detail or policy commits", async () => {
		const preview = await service.preview(owner);
		await db.mailboxAccount.update({
			where: { id: accountIds[0] },
			data: { encryptedPassword: null },
		});
		try {
			const before = await effects();
			await expect(
				service.mailImpact(owner, {
					fingerprint: preview.fingerprint,
					userId: reader,
					limit: 25,
				}),
			).rejects.toBeInstanceOf(ConflictException);
			await expect(
				service.setEnabled(owner, {
					enabled: false,
					fingerprint: preview.fingerprint,
					version: preview.version,
				}),
			).rejects.toBeInstanceOf(ConflictException);
			expect(await effects()).toBe(before);
			expect((await service.preview(owner)).fingerprint).not.toBe(
				preview.fingerprint,
			);
		} finally {
			await db.mailboxAccount.update({
				where: { id: accountIds[0] },
				data: { encryptedPassword: "impact-credential-must-never-return" },
			});
		}
	});

	it("detects account grants, old grants, old sharing, role and member changes even when policy version does not move", async () => {
		const changes = [
			async () => {
				await db.mailboxAccountGrant.update({
					where: { id: `${run}-grant-3` },
					data: { canRead: true },
				});
				return async () => {
					await db.mailboxAccountGrant.update({
						where: { id: `${run}-grant-3` },
						data: { canRead: false },
					});
				};
			},
			async () => {
				await db.accessMailboxGrant.update({
					where: { id: `${run}-legacy` },
					data: { canDownload: false },
				});
				return async () => {
					await db.accessMailboxGrant.update({
						where: { id: `${run}-legacy` },
						data: { canDownload: true },
					});
				};
			},
			async () => {
				await db.mailboxShare.delete({
					where: {
						ownerId_recipientId: { ownerId: colleague, recipientId: reader },
					},
				});
				return async () => {
					await db.mailboxShare.create({
						data: { ownerId: colleague, recipientId: reader },
					});
				};
			},
			async () => {
				await db.member.update({
					where: { id: `membership-${reader}` },
					data: { role: "admin" },
				});
				return async () => {
					await db.member.update({
						where: { id: `membership-${reader}` },
						data: { role: "member" },
					});
				};
			},
			async () => {
				await db.user.update({
					where: { id: colleague },
					data: { disabledAt: new Date() },
				});
				return async () => {
					await db.user.update({
						where: { id: colleague },
						data: { disabledAt: null },
					});
				};
			},
			async () => {
				await db.accessRole.update({
					where: { id: senderRole },
					data: { grants: [] },
				});
				return async () => {
					await db.accessRole.update({
						where: { id: senderRole },
						data: {
							grants: [{ resource: "mail", action: "send", scope: "own" }],
						},
					});
				};
			},
		];
		for (const change of changes) {
			const preview = await service.preview(owner);
			const restore = await change();
			try {
				const fresh = await service.preview(owner);
				expect(fresh.version).toBe(preview.version);
				expect(fresh.fingerprint).not.toBe(preview.fingerprint);
				await expect(
					service.mailImpact(owner, {
						fingerprint: preview.fingerprint,
						userId: reader,
						limit: 25,
					}),
				).rejects.toBeInstanceOf(ConflictException);
			} finally {
				await restore();
			}
		}
	});

	it("counts only exact Gmail permission identities and detects OAuth linkage changes", async () => {
		const preview = await service.preview(owner);
		await db.account.update({
			where: { id: googleId },
			data: { scope: `${GMAIL_SCOPE}.invalid` },
		});
		try {
			const invalid = await details();
			expect(invalid.legacyGoogleIdentityCount).toBe(0);
			expect(invalid.fingerprint).not.toBe(preview.fingerprint);
		} finally {
			await db.account.update({
				where: { id: googleId },
				data: { scope: GMAIL_SCOPE },
			});
		}
		await db.mailboxAccount.update({
			where: { id: accountIds[5] },
			data: { oauthAccountId: googleId },
		});
		try {
			const linked = await details();
			expect(linked.legacyGoogleIdentityCount).toBe(0);
			expect(linked.fingerprint).not.toBe(preview.fingerprint);
			expect(
				linked.accounts.items.find((row) => row.id === accountIds[5])
					?.granularCapabilities.canSend,
			).toBe(false);
		} finally {
			await db.mailboxAccount.update({
				where: { id: accountIds[5] },
				data: { oauthAccountId: null },
			});
		}
	});

	it("checks current administrator state again after entering each read-only snapshot", async () => {
		await expect(service.preview(reader)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		const preview = await service.preview(owner);
		await expect(
			service.mailImpact(reader, {
				fingerprint: preview.fingerprint,
				userId: reader,
				limit: 25,
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		const demoted = new AccessService(
			transactionHook(async () => {
				await db.member.update({
					where: { id: `membership-${admin}` },
					data: { role: "member" },
				});
			}),
		);
		try {
			await expect(demoted.preview(admin)).rejects.toBeInstanceOf(
				ForbiddenException,
			);
		} finally {
			await db.member.update({
				where: { id: `membership-${admin}` },
				data: { role: "admin" },
			});
		}
		const stopped = new AccessService(
			transactionHook(async () => {
				await db.user.update({
					where: { id: admin },
					data: { disabledAt: new Date() },
				});
			}),
		);
		try {
			await expect(
				stopped.mailImpact(admin, {
					fingerprint: preview.fingerprint,
					userId: reader,
					limit: 25,
				}),
			).rejects.toBeInstanceOf(ForbiddenException);
		} finally {
			await db.user.update({
				where: { id: admin },
				data: { disabledAt: null },
			});
		}
	});

	it("rechecks owner state under the policy lock and maps serialization conflicts to stale-preview errors", async () => {
		const preview = await service.preview(owner);
		const demoted = new AccessService(
			transactionHook(async () => {
				await db.member.update({
					where: { id: `membership-${owner}` },
					data: { role: "admin" },
				});
			}),
		);
		try {
			await expect(
				demoted.setEnabled(owner, {
					enabled: false,
					fingerprint: preview.fingerprint,
					version: preview.version,
				}),
			).rejects.toBeInstanceOf(ForbiddenException);
		} finally {
			await db.member.update({
				where: { id: `membership-${owner}` },
				data: { role: "owner" },
			});
		}
		const conflicting = new AccessService(
			transactionHook(async () => {
				throw { code: "P2034" };
			}),
		);
		await expect(
			conflicting.setEnabled(owner, {
				enabled: false,
				fingerprint: preview.fingerprint,
				version: preview.version,
			}),
		).rejects.toBeInstanceOf(ConflictException);
	});

	it("rejects a real owner downgrade while waiting for the policy lock", async () => {
		const preview = await service.preview(owner);
		const before = await effects();
		let release = () => {};
		let acquired = () => {};
		const releaseLock = new Promise<void>((resolve) => {
			release = resolve;
		});
		const lockAcquired = new Promise<void>((resolve) => {
			acquired = resolve;
		});
		const holding = db.$transaction(
			async (tx) => {
				await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
				acquired();
				await releaseLock;
			},
			{ timeout: 15_000 },
		);
		await lockAcquired;
		const switching = service
			.setEnabled(owner, {
				enabled: false,
				fingerprint: preview.fingerprint,
				version: preview.version,
			})
			.then(
				() => null,
				(error: unknown) => error,
			);
		try {
			let waiting = false;
			for (let attempt = 0; attempt < 100; attempt++) {
				const rows = await db.$queryRaw<
					{ count: bigint }[]
				>`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%accessPolicy%'`;
				if (Number(rows[0]?.count ?? 0) > 0) {
					waiting = true;
					break;
				}
				await Bun.sleep(10);
			}
			expect(waiting).toBe(true);
			await db.member.update({
				where: { id: `membership-${owner}` },
				data: { role: "admin" },
			});
			release();
			await holding;
			const error = await switching;
			expect(
				error instanceof ForbiddenException ||
					error instanceof ConflictException,
			).toBe(true);
			await db.member.update({
				where: { id: `membership-${owner}` },
				data: { role: "owner" },
			});
			expect(await effects()).toBe(before);
		} finally {
			release();
			await holding;
			await switching;
			await db.member.update({
				where: { id: `membership-${owner}` },
				data: { role: "owner" },
			});
		}
	}, 15_000);

	it("commits the existing owner-only policy switch without requiring every detail page to be opened", async () => {
		const preview = await service.preview(owner, { limit: 1 });
		const before = await db.accessMember.findMany({
			where: { userId: { in: users } },
			orderBy: { userId: "asc" },
		});
		const grants = await db.mailboxAccountGrant.findMany({
			where: { recipientId: { in: users } },
			orderBy: { id: "asc" },
		});
		try {
			expect(
				await service.setEnabled(owner, {
					enabled: false,
					fingerprint: preview.fingerprint,
					version: preview.version,
				}),
			).toEqual({ enabled: false });
			expect(
				await db.accessMember.findMany({
					where: { userId: { in: users } },
					orderBy: { userId: "asc" },
				}),
			).toEqual(before);
			expect(
				await db.mailboxAccountGrant.findMany({
					where: { recipientId: { in: users } },
					orderBy: { id: "asc" },
				}),
			).toEqual(grants);
			expect(
				await db.accessAudit.count({
					where: { actorId: owner, action: "policy.disable" },
				}),
			).toBe(1);
		} finally {
			await db.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: true, version: preview.version },
			});
		}
	});
});
