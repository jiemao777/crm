import { expect, test } from "bun:test";
import { db, Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { deliverCustomerPoolNotification } from "../src/companies/customer-pool-notification-delivery";
import { customerPoolEmailNotificationsEnabled } from "../src/companies/customer-pool-notification-preference";
import { enqueueCustomerPoolNotifications } from "../src/companies/customer-pool-notification-queue";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { MailSettingsService } from "../src/mail-settings/mail-settings.service";

test("personal pool mail settings persist with version checks and remain isolated between recipients", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw new Error("Owned preference database required");
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Fixture",
			slug: "fixture",
			createdAt: new Date(),
		},
	});
	await db.user.createMany({
		data: ["recipient", "other"].map((id) => ({
			id,
			name: id,
			email: `${id}@example.test`,
		})),
	});
	await db.member.createMany({
		data: ["recipient", "other"].map((id) => ({
			id,
			userId: id,
			organizationId: WORKSPACE_ID,
			role: "owner",
			createdAt: new Date(),
		})),
	});
	const service = new MailSettingsService(db, new MailLibraryService(db));
	try {
		await db.company.create({
			data: {
				id: "queued-company",
				name: "Queued isolated customer",
				ownerId: "recipient",
				customerType: "CUSTOMER",
			},
		});
		await db.customerPoolNotification.create({
			data: {
				id: "queued-reminder",
				companyId: "queued-company",
				ruleId: "fixture-rule",
				ruleVersion: 1,
				settingsVersion: 1,
				poolVersion: 1,
				recipientId: "recipient",
				identity: "a".repeat(64),
				checkedAt: new Date(),
				horizon: new Date(Date.now() + 86400000),
			},
		});
		expect(await customerPoolEmailNotificationsEnabled(db, "recipient")).toBe(
			true,
		);
		const disabled = await service.savePreferences(
			{
				expectedVersion: null,
				settings: { customerPoolEmailNotifications: false },
			},
			"recipient",
		);
		expect(disabled.effective.customerPoolEmailNotifications).toBe(false);
		expect(await customerPoolEmailNotificationsEnabled(db, "recipient")).toBe(
			false,
		);
		expect(await customerPoolEmailNotificationsEnabled(db, "other")).toBe(true);
		expect(await db.mailPreference.count()).toBe(1);
		let sends = 0;
		const deliver = () =>
			deliverCustomerPoolNotification(
				db,
				"queued-reminder",
				{
					CUSTOMER_NOTIFICATION_SMTP_HOST: "smtp.example.test",
					CUSTOMER_NOTIFICATION_FROM: "system@example.test",
				},
				async () => {
					sends++;
					return { accepted: true };
				},
			);
		expect(await deliver()).toEqual({ status: "SKIPPED" });
		const canceled = await db.customerPoolNotification.findUniqueOrThrow({
			where: { id: "queued-reminder" },
		});
		expect(canceled.status).toBe("CANCELLED");
		expect(canceled.sendLeaseId).toBeNull();
		expect(canceled.version).toBe(2);
		expect(sends).toBe(0);
		expect(
			await db.accessAudit.count({
				where: {
					action: "customer.pool.notification.cancel",
					targetId: "queued-reminder",
				},
			}),
		).toBe(1);
		expect(await deliver()).toEqual({ status: "SKIPPED" });
		expect(
			await db.accessAudit.count({
				where: {
					action: "customer.pool.notification.cancel",
					targetId: "queued-reminder",
				},
			}),
		).toBe(1);
		await expect(
			service.savePreferences(
				{
					expectedVersion: null,
					settings: { customerPoolEmailNotifications: true },
				},
				"recipient",
			),
		).rejects.toThrow("Mail settings changed");
		expect(await customerPoolEmailNotificationsEnabled(db, "recipient")).toBe(
			false,
		);
		const enabled = await service.savePreferences(
			{
				expectedVersion: disabled.version,
				settings: { customerPoolEmailNotifications: true },
			},
			"recipient",
		);
		expect(enabled.effective.customerPoolEmailNotifications).toBe(true);
		await db.customerPoolSettings.create({
			data: {
				id: WORKSPACE_ID,
				cooldownEnabled: false,
				cooldownDays: null,
				showHistoricalDealsAfterClaim: false,
				showContactsInPool: true,
				releaseReasonRequired: false,
				notificationLeadDays: 2,
				hideDisabledWhitelistMembers: true,
				timezone: "UTC",
			},
		});
		await db.customerPoolRule.create({
			data: {
				id: "fixture-rule",
				name: "Fixture reminder",
				enabled: true,
				target: { kind: "STAGE", stageId: null },
				condition: "NO_CONTACT",
				days: 7,
				startsAt: new Date(Date.now() - 10 * 86400000),
				createdById: "recipient",
				configuredById: "recipient",
			},
		});
		await db.company.update({
			where: { id: "queued-company" },
			data: { createdAt: new Date(Date.now() - 6 * 86400000) },
		});
		const queued = await enqueueCustomerPoolNotifications(
			db,
			"fixture-rule",
			new Date(),
		);
		expect(queued.created).toHaveLength(1);
		const newId = queued.created[0];
		if (!newId) throw new Error("Missing queued reminder");
		let transactions = 0;
		let closedVersion: number | null = null;
		const observed = new Proxy(db, {
			get(target, key, receiver) {
				if (key !== "$transaction") return Reflect.get(target, key, receiver);
				return async (
					operation: (tx: Prisma.TransactionClient) => Promise<unknown>,
					options: { isolationLevel: Prisma.TransactionIsolationLevel },
				) => {
					transactions++;
					if (transactions === 2) {
						expect(
							(
								await db.customerPoolNotification.findUniqueOrThrow({
									where: { id: newId },
								})
							).status,
						).toBe("SENDING");
						const closed = await service.savePreferences(
							{
								expectedVersion: enabled.version,
								settings: { customerPoolEmailNotifications: false },
							},
							"recipient",
						);
						closedVersion = closed.version;
					}
					return target.$transaction(operation, options);
				};
			},
		});
		expect(
			await deliverCustomerPoolNotification(
				observed,
				newId,
				{
					CUSTOMER_NOTIFICATION_SMTP_HOST: "smtp.example.test",
					CUSTOMER_NOTIFICATION_FROM: "system@example.test",
				},
				async () => {
					sends++;
					return { accepted: true };
				},
			),
		).toEqual({ status: "SKIPPED" });
		expect(transactions).toBe(2);
		expect(sends).toBe(0);
		const afterClose = await db.customerPoolNotification.findUniqueOrThrow({
			where: { id: newId },
		});
		expect(afterClose.status).toBe("CANCELLED");
		expect(afterClose.sendLeaseUntil).toBeNull();
		expect(
			await db.accessAudit.count({
				where: { targetId: newId, action: "customer.pool.notification.submit" },
			}),
		).toBe(1);
		expect(
			await db.accessAudit.count({
				where: { targetId: newId, action: "customer.pool.notification.cancel" },
			}),
		).toBe(1);
		expect(
			(await enqueueCustomerPoolNotifications(db, "fixture-rule", new Date()))
				.created,
		).toEqual([]);
		expect(await deliver()).toEqual({ status: "SKIPPED" });
		expect(sends).toBe(0);
		expect(
			(
				await db.customerPoolNotification.findUniqueOrThrow({
					where: { id: "queued-reminder" },
				})
			).status,
		).toBe("CANCELLED");
		expect(await customerPoolEmailNotificationsEnabled(db, "recipient")).toBe(
			false,
		);
		await db.user.update({
			where: { id: "recipient" },
			data: { disabledAt: new Date() },
		});
		await expect(
			service.savePreferences(
				{
					expectedVersion: closedVersion,
					settings: { customerPoolEmailNotifications: false },
				},
				"recipient",
			),
		).rejects.toThrow();
		expect(await customerPoolEmailNotificationsEnabled(db, "recipient")).toBe(
			false,
		);
	} finally {
		await db.company.deleteMany({ where: { id: "queued-company" } });
		await db.accessAudit.deleteMany({
			where: { actorId: { in: ["recipient", "other"] } },
		});
		expect(await db.customerPoolNotification.count()).toBe(0);
		await db.user.deleteMany({ where: { id: { in: ["recipient", "other"] } } });
		expect(await db.mailPreference.count()).toBe(0);
		await db.$disconnect();
	}
}, 30000);
