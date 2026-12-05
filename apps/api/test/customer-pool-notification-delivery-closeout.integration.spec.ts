import { expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { db } from "@crm/db";
import {
	deliverCustomerPoolNotification,
	recoverCustomerPoolNotificationDelivery,
} from "../src/companies/customer-pool-notification-delivery";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw new Error("Owned notification closeout database required");

test("disabled submission leaves pending work untouched and expired leases never become automatic retries", async () => {
	const company = await db.company.create({
		data: { name: "Owned reminder recovery" },
	});
	const now = new Date();
	const identifiers = ["pending", "expired", "live", "failed", "unknown"];
	try {
		for (const identifier of identifiers)
			await db.customerPoolNotification.create({
				data: {
					id: identifier,
					companyId: company.id,
					ruleId: "owned-rule",
					ruleVersion: 1,
					settingsVersion: 1,
					poolVersion: 1,
					recipientId: "owned-recipient",
					identity: createHash("sha256").update(identifier).digest("hex"),
					checkedAt: now,
					horizon: new Date(now.getTime() + 86400000),
					status:
						identifier === "pending"
							? "PENDING"
							: identifier === "failed"
								? "FAILED"
								: identifier === "unknown"
									? "UNKNOWN"
									: "SENDING",
					...(identifier === "expired" || identifier === "live"
						? {
								sendLeaseId: randomUUID(),
								sendLeaseUntil: new Date(
									now.getTime() + (identifier === "expired" ? -1 : 60000),
								),
							}
						: {}),
				},
			});
		const initial = await db.customerPoolNotification.findUniqueOrThrow({
			where: { id: "pending" },
		});
		let sends = 0;
		const send = async () => {
			sends++;
			return { accepted: true as const };
		};
		const configuration = {
			CUSTOMER_NOTIFICATION_SMTP_HOST: "smtp.example.test",
			CUSTOMER_NOTIFICATION_FROM: "system@example.test",
		};
		expect(
			await deliverCustomerPoolNotification(
				db,
				"pending",
				{ ...configuration, MAIL_SENDING_ENABLED: "false" },
				send,
			),
		).toEqual({ status: "UNAVAILABLE" });
		expect(
			await db.customerPoolNotification.findUniqueOrThrow({
				where: { id: "pending" },
			}),
		).toEqual(initial);
		expect(await db.accessAudit.count()).toBe(0);
		expect(sends).toBe(0);
		expect(await recoverCustomerPoolNotificationDelivery(db, now)).toEqual({
			recovered: 1,
		});
		const expired = await db.customerPoolNotification.findUniqueOrThrow({
			where: { id: "expired" },
		});
		expect(expired.status).toBe("UNKNOWN");
		expect(expired.version).toBe(2);
		expect(expired.sendLeaseUntil).toBeNull();
		expect(
			(
				await db.customerPoolNotification.findUniqueOrThrow({
					where: { id: "live" },
				})
			).status,
		).toBe("SENDING");
		expect(await recoverCustomerPoolNotificationDelivery(db, now)).toEqual({
			recovered: 0,
		});
		for (const identifier of ["expired", "failed", "unknown", "live"])
			expect(
				await deliverCustomerPoolNotification(
					db,
					identifier,
					configuration,
					send,
				),
			).toEqual({ status: "SKIPPED" });
		expect(sends).toBe(0);
		expect(
			await db.accessAudit.count({
				where: {
					action: "customer.pool.notification.recover",
					targetId: "expired",
				},
			}),
		).toBe(1);
	} finally {
		await db.accessAudit.deleteMany({
			where: { targetId: { in: identifiers } },
		});
		await db.company.delete({ where: { id: company.id } });
		await db.$disconnect();
	}
});
