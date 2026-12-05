import { afterAll, beforeAll, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { type Db, db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException, Global, Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { DATABASE } from "../src/database/database.constants";
import { MailDelivery } from "../src/mail/mail-delivery";
import {
	MailIngestionService,
	type NormalizedMailMessage,
} from "../src/mail/mail-ingestion.service";
import { MailAutoReplyModule } from "../src/mail-settings/mail-auto-reply.module";
import { MailAutoReplyService } from "../src/mail-settings/mail-auto-reply.service";
import { MailAutoReplyEventsService } from "../src/mail-settings/mail-auto-reply-events.service";
import { MailAutoReplyLeaseService } from "../src/mail-settings/mail-auto-reply-lease.service";
import { MailAutoReplyReservationService } from "../src/mail-settings/mail-auto-reply-reservation.service";
import { MailAutoReplyRunnerService } from "../src/mail-settings/mail-auto-reply-runner.service";
import { MailAutoReplySchedulerService } from "../src/mail-settings/mail-auto-reply-scheduler.service";
import { MailSubmissionError } from "../src/zoho/mail-submission";
import type {
	ZohoMailDraft,
	ZohoSmtpService,
} from "../src/zoho/zoho-smtp.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

@Global()
@Module({
	providers: [{ provide: DATABASE, useValue: db }],
	exports: [DATABASE],
})
class AutoReplyFixtureDatabaseModule {}

test("auto reply module resolves shared transport and worker dependencies without starting timers", async () => {
	const module = await Test.createTestingModule({
		imports: [
			AutoReplyFixtureDatabaseModule,
			ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
			MailAutoReplyModule,
		],
	}).compile();
	try {
		expect(module.get(MailAutoReplyService)).toBeInstanceOf(
			MailAutoReplyService,
		);
		expect(module.get(MailAutoReplyReservationService)).toBeInstanceOf(
			MailAutoReplyReservationService,
		);
		expect(module.get(MailAutoReplyRunnerService)).toBeInstanceOf(
			MailAutoReplyRunnerService,
		);
		expect(module.get(MailAutoReplySchedulerService)).toBeInstanceOf(
			MailAutoReplySchedulerService,
		);
	} finally {
		await module.close();
	}
});

requireOwnedMailDatabase();

let workspaceCreated = false;
beforeAll(async () => {
	if (await db.organization.findUnique({ where: { id: WORKSPACE_ID } })) return;
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Automatic reply fixture",
			slug: `auto-reply-${randomUUID()}`,
			createdAt: new Date(),
		},
	});
	workspaceCreated = true;
});
afterAll(async () => {
	if (workspaceCreated) {
		expect(
			await db.member.count({ where: { organizationId: WORKSPACE_ID } }),
		).toBe(0);
		await db.organization.delete({ where: { id: WORKSPACE_ID } });
	}
	await db.$disconnect();
});

test("automatic reply leases are exclusive across independent worker processes", async () => {
	const actor = `auto-reply-process-${randomUUID()}`;
	try {
		await db.user.create({
			data: {
				id: actor,
				name: "Isolated claim worker",
				email: `${actor}@example.test`,
			},
		});
		await db.mailboxAccount.create({
			data: {
				id: actor,
				userId: actor,
				provider: "IMAP",
				email: `${actor}@example.test`,
			},
		});
		const delivery = await db.mailAutoReplyDelivery.create({
			data: {
				mailboxAccountId: actor,
				sourceMessageId: actor,
				recipient: "isolated@example.test",
				subject: "Fixture",
				body: "Fixture",
				preferenceVersion: 1,
			},
		});
		const workerPath = new URL(
			"./support/mail-auto-reply-claim-worker.ts",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1");
		const worker = () =>
			new Promise<boolean>((resolve, reject) => {
				const child = spawn(process.execPath, [workerPath, delivery.id], {
					env: {
						...process.env,
						AUTO_REPLY_CLAIM_TEST: "isolated",
						MAIL_SENDING_ENABLED: "false",
					},
					windowsHide: true,
					stdio: ["ignore", "pipe", "pipe"],
				});
				let output = "";
				child.stdout.on("data", (chunk) => {
					output += chunk.toString();
				});
				child.stderr.resume();
				const deadline = setTimeout(() => {
					child.kill();
					reject(new Error("Isolated claim worker timeout"));
				}, 10000);
				child.once("error", (error) => {
					clearTimeout(deadline);
					reject(error);
				});
				child.once("close", (code) => {
					clearTimeout(deadline);
					if (code !== 0) {
						reject(new Error("Isolated claim worker failed"));
						return;
					}
					try {
						const result = JSON.parse(output);
						if (typeof result.claimed !== "boolean")
							throw new Error("Invalid worker result");
						resolve(result.claimed);
					} catch (error) {
						reject(error);
					}
				});
			});
		const results = await Promise.allSettled([worker(), worker()]);
		const outcomes = results.map((result) => {
			if (result.status === "rejected") throw result.reason;
			return result.value;
		});
		expect(outcomes.sort()).toEqual([false, true]);
		const stored = await db.mailAutoReplyDelivery.findUniqueOrThrow({
			where: { id: delivery.id },
		});
		expect(stored.status).toBe("SENDING");
		expect(stored.leaseId).not.toBeNull();
		expect(stored.attemptId).toBeNull();
		expect(
			await new MailAutoReplyLeaseService(db).claim(delivery.id),
		).toBeNull();
	} finally {
		await db.user.deleteMany({ where: { id: actor } });
		expect(
			await db.mailAutoReplyDelivery.count({
				where: { mailboxAccountId: actor },
			}),
		).toBe(0);
	}
});

test("automatic reply scanning passes twenty failing tasks and revisits earlier work", async () => {
	const actor = `auto-reply-scan-${randomUUID()}`;
	const previousSending = process.env.MAIL_SENDING_ENABLED;
	const previousQueue = process.env.MAIL_SEND_QUEUE_ENABLED;
	const calls: string[] = [];
	try {
		await db.user.create({
			data: { id: actor, name: actor, email: `${actor}@example.test` },
		});
		await db.mailboxAccount.create({
			data: {
				id: actor,
				userId: actor,
				provider: "IMAP",
				email: `${actor}@example.test`,
			},
		});
		const createdAt = new Date("2026-10-10T00:00:00Z");
		const ids = Array.from(
			{ length: 21 },
			(_, index) => `${actor}-${String(index).padStart(2, "0")}`,
		);
		await db.mailAutoReplyDelivery.createMany({
			data: ids.map((id) => ({
				id,
				mailboxAccountId: actor,
				sourceMessageId: id,
				recipient: "scan@example.test",
				subject: "Fixture",
				body: "Fixture",
				preferenceVersion: 1,
				createdAt,
			})),
		});
		const scoped = new Proxy(db, {
			get(target, key) {
				if (key !== "mailAutoReplyDelivery") return Reflect.get(target, key);
				return new Proxy(target.mailAutoReplyDelivery, {
					get(deliveries, operation) {
						if (operation !== "findMany")
							return Reflect.get(deliveries, operation);
						return (input: { where: object }) =>
							deliveries.findMany({
								...input,
								where: { AND: [input.where, { mailboxAccountId: actor }] },
							});
					},
				});
			},
		});
		const scheduler = new MailAutoReplySchedulerService(
			scoped,
			{ recoverExpired: async () => {} } as never,
			{
				run: async (id: string) => {
					calls.push(id);
					if (id !== ids[20]) throw new Error("Injected pending failure");
					await db.mailAutoReplyDelivery.update({
						where: { id },
						data: { status: "CANCELED" },
					});
				},
			} as never,
			{ runDue: async () => {} } as never,
		);
		process.env.MAIL_SENDING_ENABLED = "true";
		process.env.MAIL_SEND_QUEUE_ENABLED = "true";
		await scheduler.runDue();
		expect(calls).toEqual(ids.slice(0, 20));
		await db.emailThread.create({
			data: {
				id: actor,
				rootMessageId: actor,
				firstMessageAt: createdAt,
				lastMessageAt: createdAt,
			},
		});
		await db.emailMessage.createMany({
			data: ids.map((id) => ({
				id,
				rfcMessageId: id,
				threadId: actor,
				direction: "INBOUND",
				fromEmail: "scan@example.test",
				recipients: [],
				sentAt: createdAt,
			})),
		});
		await db.mailAutoReplyEvent.createMany({
			data: ids.map((id) => ({
				id,
				userId: actor,
				mailboxAccountId: actor,
				messageId: id,
				createdAt,
				retryAt: createdAt,
			})),
		});
		const eventDb = new Proxy(db, {
			get(target, key) {
				if (key !== "mailAutoReplyEvent") return Reflect.get(target, key);
				return new Proxy(target.mailAutoReplyEvent, {
					get(events, operation) {
						if (operation === "findMany")
							return (input: { where: object }) =>
								events.findMany({
									...input,
									where: { AND: [input.where, { mailboxAccountId: actor }] },
								});
						if (operation === "updateMany")
							return (input: { where: { id: string }; data: object }) => {
								if (input.where.id !== ids[20])
									throw new Error("Injected retry persistence failure");
								return events.updateMany(input);
							};
						return Reflect.get(events, operation);
					},
				});
			},
		});
		const eventCalls: string[] = [];
		const eventWorker = new MailAutoReplyEventsService(eventDb, {
			reserve: async (_user: string, _account: string, messageId: string) => {
				eventCalls.push(messageId);
				if (messageId !== ids[20])
					throw new Error("Injected reservation failure");
				return null;
			},
		} as never);
		expect(await eventWorker.runDue(createdAt)).toBe(20);
		expect(await eventWorker.runDue(createdAt)).toBe(1);
		expect(eventCalls).toEqual(ids);
		expect(await eventWorker.runDue(createdAt)).toBe(20);
		expect(
			await db.mailAutoReplyEvent.count({
				where: { mailboxAccountId: actor, processedAt: null },
			}),
		).toBe(20);
		await scheduler.runDue();
		expect(calls).toEqual(ids);
		calls.length = 0;
		await scheduler.runDue();
		expect(calls).toEqual(ids.slice(0, 20));
	} finally {
		if (previousSending === undefined) delete process.env.MAIL_SENDING_ENABLED;
		else process.env.MAIL_SENDING_ENABLED = previousSending;
		if (previousQueue === undefined) delete process.env.MAIL_SEND_QUEUE_ENABLED;
		else process.env.MAIL_SEND_QUEUE_ENABLED = previousQueue;
		await db.user.deleteMany({ where: { id: actor } });
		await db.emailThread.deleteMany({ where: { id: actor } });
		expect(
			await db.mailAutoReplyDelivery.count({
				where: { mailboxAccountId: actor },
			}),
		).toBe(0);
	}
});

test("reservation deduplicates concurrent ingestion and persists cooldown plus immutable content", async () => {
	const actor = `auto-reply-reserve-${randomUUID()}`;
	const email = `${actor}@example.invalid`;
	const now = new Date("2026-10-10T00:00:00Z");
	const service = new MailAutoReplyReservationService(db);
	const initialSending = process.env.MAIL_SENDING_ENABLED;
	try {
		await db.$transaction(async (tx) => {
			await tx.user.create({ data: { id: actor, name: actor, email } });
			await tx.member.create({
				data: {
					id: actor,
					userId: actor,
					organizationId: WORKSPACE_ID,
					role: "owner",
					createdAt: now,
				},
			});
			await tx.mailboxAccount.create({
				data: {
					id: actor,
					userId: actor,
					provider: "IMAP",
					email,
					smtpHost: "smtp.example.invalid",
					encryptedPassword: "unused-fixture",
				},
			});
			await tx.mailAutoReplyPreference.create({
				data: {
					mailboxAccountId: actor,
					enabled: true,
					enabledAt: now,
					subject: "Original subject",
					body: "Original body",
					createdAt: now,
				},
			});
			await tx.emailThread.create({
				data: {
					id: actor,
					rootMessageId: actor,
					firstMessageAt: now,
					lastMessageAt: now,
				},
			});
			for (let index = 0; index < 11; index++) {
				const id = `${actor}-${index}`;
				await tx.emailMessage.create({
					data: {
						id,
						rfcMessageId: id,
						threadId: actor,
						direction: "INBOUND",
						fromEmail: "visible@example.test",
						returnPath:
							index === 8
								? "<recovery@example.test>"
								: "<reverse@example.test>",
						recipients: [{ email, kind: "to" }],
						sentAt: now,
						syncs: {
							create: {
								userId: actor,
								mailboxAccountId: actor,
								source:
									index === 3
										? `import:${actor}`
										: index === 7
											? `zoho:${actor}-other:inbox`
											: `zoho:${actor}:inbox`,
							},
						},
					},
				});
			}
		});
		expect(await service.reserve(actor, actor, `${actor}-3`, now)).toBeNull();
		const ingestion = new MailIngestionService(
			db,
			{ async touch() {} } as never,
			{ async mailReceived() {}, async inquiryChanged() {} } as never,
		);
		const ingestionMailbox = await ingestion.forMailbox({
			source: "zoho",
			userId: actor,
			mailboxAccountId: actor,
			mailboxAddress: email,
			autoCreate: false,
			skipRules: true,
		});
		const ingestedMessage: NormalizedMailMessage = {
			rfcMessageId: `${actor}-ingested`,
			rootMessageId: actor,
			subject: "Ingested fixture",
			from: { email: "ingestion@example.test", name: null },
			recipients: [{ email, name: null, kind: "to" }],
			returnPath: "<ingestion@example.test>",
			body: "Fixture body",
			bodyHtml: null,
			sentAt: now,
			direction: "INBOUND",
			providerMessageId: "fixture-provider-message",
			folderId: null,
			isRead: false,
			starred: false,
			attachments: [],
		};
		const written = await ingestionMailbox.ingest(ingestedMessage);
		expect(written.status).toBe("written");
		expect(
			await db.mailAutoReplyEvent.count({
				where: { mailboxAccountId: actor, messageId: written.messageId },
			}),
		).toBe(1);
		const block = await db.mailBlacklist.create({
			data: {
				userId: actor,
				mailboxAccountId: actor,
				kind: "ADDRESS",
				value: "ingestion@example.test",
			},
		});
		expect(
			await service.reserve(actor, actor, written.messageId, now),
		).toBeNull();
		await db.mailBlacklist.delete({ where: { id: block.id } });
		await db.mailPersonalState.create({
			data: {
				userId: actor,
				messageId: written.messageId,
				isRead: false,
				starred: false,
				deletedAt: now,
			},
		});
		expect(
			await service.reserve(actor, actor, written.messageId, now),
		).toBeNull();
		await db.mailPersonalState.delete({
			where: {
				userId_messageId: { userId: actor, messageId: written.messageId },
			},
		});
		expect((await ingestionMailbox.ingest(ingestedMessage)).status).toBe(
			"existing",
		);
		expect(
			await db.mailAutoReplyEvent.count({
				where: { mailboxAccountId: actor, messageId: written.messageId },
			}),
		).toBe(1);
		await db.mailAutoReplyEvent.updateMany({
			where: { mailboxAccountId: actor, messageId: written.messageId },
			data: { processedAt: now },
		});
		const secondAccount = await db.mailboxAccount.create({
			data: {
				userId: actor,
				provider: "IMAP",
				email: `second-${email}`,
				smtpHost: "smtp.example.invalid",
				encryptedPassword: "unused-fixture",
			},
		});
		const secondMailbox = await ingestion.forMailbox({
			source: "gmail",
			userId: actor,
			mailboxAccountId: secondAccount.id,
			mailboxAddress: secondAccount.email,
			autoCreate: false,
			skipRules: true,
		});
		const brokenEvents = new Proxy(db, {
			get(target, key) {
				if (key !== "$transaction") return Reflect.get(target, key);
				return (callback: (tx: unknown) => Promise<unknown>) =>
					target.$transaction((tx) =>
						callback(
							new Proxy(tx, {
								get(transaction, property) {
									if (property !== "mailAutoReplyEvent")
										return Reflect.get(transaction, property);
									return {
										upsert: async () => {
											throw new Error("Injected merged event failure");
										},
									};
								},
							}),
						),
					);
			},
		});
		const brokenMailbox = await new MailIngestionService(
			brokenEvents,
			{ async touch() {} } as never,
			{ async mailReceived() {}, async inquiryChanged() {} } as never,
		).forMailbox({
			source: "gmail",
			userId: actor,
			mailboxAccountId: secondAccount.id,
			mailboxAddress: secondAccount.email,
			autoCreate: false,
			skipRules: true,
		});
		await expect(brokenMailbox.ingest(ingestedMessage)).rejects.toThrow(
			"Injected merged event failure",
		);
		expect(
			await db.emailMessageSync.count({
				where: {
					messageId: written.messageId,
					mailboxAccountId: secondAccount.id,
				},
			}),
		).toBe(0);
		expect(
			await db.mailAutoReplyEvent.count({
				where: {
					messageId: written.messageId,
					mailboxAccountId: secondAccount.id,
				},
			}),
		).toBe(0);
		expect((await secondMailbox.ingest(ingestedMessage)).status).toBe(
			"existing",
		);
		const secondEvent = await db.mailAutoReplyEvent.findUniqueOrThrow({
			where: {
				mailboxAccountId_messageId: {
					mailboxAccountId: secondAccount.id,
					messageId: written.messageId,
				},
			},
		});
		expect(secondEvent.userId).toBe(actor);
		await db.mailAutoReplyEvent.update({
			where: { id: secondEvent.id },
			data: { processedAt: now },
		});
		await secondMailbox.ingest(ingestedMessage);
		expect(
			await db.mailAutoReplyEvent.count({
				where: {
					mailboxAccountId: secondAccount.id,
					messageId: written.messageId,
				},
			}),
		).toBe(1);
		expect(
			(
				await db.mailAutoReplyEvent.findUniqueOrThrow({
					where: { id: secondEvent.id },
				})
			).processedAt,
		).toEqual(now);
		expect(await service.reserve(actor, actor, `${actor}-7`, now)).toBeNull();
		const event = await db.mailAutoReplyEvent.create({
			data: {
				mailboxAccountId: actor,
				messageId: `${actor}-7`,
				userId: actor,
				retryAt: now,
			},
		});
		const failedReservations = new Proxy(service, {
			get(target, property) {
				return property === "reserve"
					? async () => {
							throw new Error("Injected reservation failure");
						}
					: Reflect.get(target, property);
			},
		});
		const recoveryEvent = await db.mailAutoReplyEvent.create({
			data: {
				mailboxAccountId: actor,
				messageId: `${actor}-8`,
				userId: actor,
				retryAt: now,
			},
		});
		expect(
			await new MailAutoReplyEventsService(db, failedReservations).runDue(now),
		).toBe(2);
		const deferred = await db.mailAutoReplyEvent.findUniqueOrThrow({
			where: { id: event.id },
		});
		expect(deferred.processedAt).toBeNull();
		expect(deferred.attempts).toBe(1);
		expect(deferred.retryAt).toEqual(new Date(now.getTime() + 5 * 60_000));
		const eventWorker = new MailAutoReplyEventsService(db, service);
		expect(await eventWorker.runDue(now)).toBe(0);
		expect(await eventWorker.runDue(deferred.retryAt)).toBe(2);
		const recovered = await db.mailAutoReplyDelivery.findUniqueOrThrow({
			where: {
				mailboxAccountId_sourceMessageId: {
					mailboxAccountId: actor,
					sourceMessageId: `${actor}-8`,
				},
			},
		});
		expect(recovered.recipient).toBe("recovery@example.test");
		expect(recovered.status).toBe("PENDING");
		const raceLease = await new MailAutoReplyLeaseService(db).claim(
			recovered.id,
			now,
		);
		if (!raceLease) throw new Error("Missing race lease fixture");
		let arrivals = 0;
		let release = () => {};
		const barrier = new Promise<void>((resolve) => {
			release = resolve;
		});
		const racingDb = new Proxy(db, {
			get(target, property) {
				if (property !== "$transaction") return Reflect.get(target, property);
				return (
					callback: (tx: unknown) => Promise<unknown>,
					options: Parameters<Db["$transaction"]>[1],
				) =>
					target.$transaction(
						(tx) =>
							callback(
								new Proxy(tx, {
									get(transaction, key) {
										if (key !== "mailAutoReplyPreference")
											return Reflect.get(transaction, key);
										return new Proxy(transaction.mailAutoReplyPreference, {
											get(preferences, operation) {
												if (operation !== "findUnique")
													return Reflect.get(preferences, operation);
												return async (...args: unknown[]) => {
													const row = await Reflect.apply(
														preferences.findUnique,
														preferences,
														args,
													);
													arrivals++;
													if (arrivals === 2) release();
													await barrier;
													return row;
												};
											},
										});
									},
								}),
							),
						options,
					);
			},
		});
		const raced = await Promise.allSettled([
			new MailAutoReplyLeaseService(racingDb).beginSubmission(
				recovered.id,
				raceLease.leaseId,
				now,
			),
			new MailAutoReplyService(racingDb).save(actor, {
				mailboxAccountId: actor,
				expectedVersion: 1,
				enabled: false,
				subject: "Original subject",
				body: "Original body",
			}),
		]);
		expect(arrivals).toBe(2);
		const racedDelivery = await db.mailAutoReplyDelivery.findUniqueOrThrow({
			where: { id: recovered.id },
		});
		const started = raced[0]?.status === "fulfilled" ? raced[0].value : null;
		const disabledSuccessfully = raced[1]?.status === "fulfilled";
		expect(Boolean(started) || disabledSuccessfully).toBe(true);
		expect(
			racedDelivery.status === "CANCELED" && Boolean(racedDelivery.attemptId),
		).toBe(false);
		if (started) expect(racedDelivery.attemptId).toBe(started);
		else expect(racedDelivery.attemptId).toBeNull();
		if (racedDelivery.attemptId)
			await db.emailSendAttempt.delete({
				where: { id: racedDelivery.attemptId },
			});
		await db.mailAutoReplyDelivery.update({
			where: { id: recovered.id },
			data: {
				status: "PENDING",
				attemptId: null,
				leaseId: null,
				leaseUntil: null,
			},
		});
		await db.mailAutoReplyPreference.update({
			where: { mailboxAccountId: actor },
			data: { enabled: true, enabledAt: now, version: 1 },
		});
		expect(
			(
				await db.mailAutoReplyEvent.findUniqueOrThrow({
					where: { id: recoveryEvent.id },
				})
			).processedAt,
		).toEqual(deferred.retryAt);
		expect(
			(
				await db.mailAutoReplyEvent.findUniqueOrThrow({
					where: { id: event.id },
				})
			).processedAt,
		).toEqual(deferred.retryAt);
		expect(await eventWorker.runDue(deferred.retryAt)).toBe(0);
		expect(
			await db.mailAutoReplyDelivery.count({
				where: { mailboxAccountId: actor, sourceMessageId: `${actor}-8` },
			}),
		).toBe(1);
		await db.emailMessage.update({
			where: { id: `${actor}-2` },
			data: { sentAt: new Date(now.getTime() - 1) },
		});
		expect(await service.reserve(actor, actor, `${actor}-2`, now)).toBeNull();
		const competing = await Promise.all([
			service.reserve(actor, actor, `${actor}-0`, now),
			service.reserve(actor, actor, `${actor}-0`, now),
		]);
		expect(competing.filter(Boolean)).toHaveLength(1);
		const delivery = competing.find((value) => value !== null);
		if (!delivery) throw new Error("Missing delivery fixture");
		const leases = new MailAutoReplyLeaseService(db);
		const claims = await Promise.all([
			leases.claim(delivery.id, now),
			leases.claim(delivery.id, now),
		]);
		expect(claims.filter(Boolean)).toHaveLength(1);
		const lease = claims.find((claim) => claim !== null);
		if (!lease) throw new Error("Missing lease fixture");
		const submissionBlock = await db.mailBlacklist.create({
			data: {
				userId: actor,
				mailboxAccountId: actor,
				kind: "ADDRESS",
				value: "visible@example.test",
			},
		});
		expect(
			await leases.beginSubmission(delivery.id, lease.leaseId, now),
		).toBeNull();
		expect(await db.emailSendAttempt.count({ where: { userId: actor } })).toBe(
			0,
		);
		await db.mailBlacklist.delete({ where: { id: submissionBlock.id } });
		await db.mailboxAccount.update({
			where: { id: actor },
			data: { enabled: false },
		});
		await expect(
			leases.beginSubmission(delivery.id, lease.leaseId, now),
		).rejects.toThrow("cannot send");
		expect(
			(
				await db.mailAutoReplyDelivery.findUniqueOrThrow({
					where: { id: delivery.id },
				})
			).attemptId,
		).toBeNull();
		await db.mailboxAccount.update({
			where: { id: actor },
			data: { enabled: true },
		});
		await db.mailAutoReplyPreference.update({
			where: { mailboxAccountId: actor },
			data: { enabled: false, enabledAt: null },
		});
		expect(
			await leases.beginSubmission(delivery.id, lease.leaseId, now),
		).toBeNull();
		expect(
			(
				await db.mailAutoReplyDelivery.findUniqueOrThrow({
					where: { id: delivery.id },
				})
			).attemptId,
		).toBeNull();
		await db.mailAutoReplyPreference.update({
			where: { mailboxAccountId: actor },
			data: { enabled: true, enabledAt: now },
		});
		expect(
			await leases.beginSubmission(delivery.id, "wrong-token", now),
		).toBeNull();
		const expired = new Date(now.getTime() + 15 * 60_000);
		expect(await leases.recoverExpired(expired)).toEqual({
			uncertain: 0,
			retryable: 1,
		});
		expect(
			await leases.beginSubmission(delivery.id, lease.leaseId, now),
		).toBeNull();
		const newLease = await leases.claim(delivery.id, expired);
		if (!newLease) throw new Error("Missing recovered lease fixture");
		expect(newLease.leaseId).not.toBe(lease.leaseId);
		const attemptId = await leases.beginSubmission(
			delivery.id,
			newLease.leaseId,
			expired,
		);
		expect(attemptId).not.toBeNull();
		if (!attemptId) throw new Error("Missing submission fixture");
		expect(
			(
				await db.emailSendAttempt.findUniqueOrThrow({
					where: { id: attemptId },
				})
			).outcome,
		).toBe("SUBMITTING");
		expect(
			await leases.beginSubmission(delivery.id, newLease.leaseId, expired),
		).toBeNull();
		expect(
			await leases.cancelBeforeSubmission(
				delivery.id,
				newLease.leaseId,
				expired,
			),
		).toBe(false);
		const expiredAgain = new Date(expired.getTime() + 15 * 60_000);
		expect(await leases.recoverExpired(expiredAgain)).toEqual({
			uncertain: 1,
			retryable: 0,
		});
		expect(
			await leases.finish(
				delivery.id,
				newLease.leaseId,
				attemptId,
				"SENT",
				expiredAgain,
			),
		).toBe(false);
		expect(await leases.claim(delivery.id, expiredAgain)).toBeNull();
		expect(
			(
				await db.emailSendAttempt.findUniqueOrThrow({
					where: { id: attemptId },
				})
			).outcome,
		).toBe("UNKNOWN");
		expect(
			(
				await db.mailAutoReplyDelivery.findUniqueOrThrow({
					where: { id: delivery.id },
				})
			).status,
		).toBe("UNKNOWN");
		await db.mailAutoReplyDelivery.update({
			where: { id: delivery.id },
			data: { status: "PENDING", attemptId: null },
		});
		expect(delivery.recipient).toBe("reverse@example.test");
		expect(delivery.preferenceVersion).toBe(1);
		await db.mailAutoReplyPreference.update({
			where: { mailboxAccountId: actor },
			data: { subject: "Changed subject", body: "Changed body", version: 2 },
		});
		expect(
			(
				await db.mailAutoReplyDelivery.findUniqueOrThrow({
					where: { id: delivery.id },
				})
			).subject,
		).toBe("Original subject");
		const boundary = new Date(now.getTime() + 4 * 24 * 60 * 60_000);
		expect(
			await service.reserve(actor, actor, `${actor}-1`, boundary),
		).toBeNull();
		await db.mailAutoReplyDelivery.update({
			where: { id: delivery.id },
			data: { status: "UNKNOWN" },
		});
		expect(
			await service.reserve(actor, actor, `${actor}-1`, boundary),
		).toBeNull();
		await db.mailAutoReplyDelivery.update({
			where: { id: delivery.id },
			data: { status: "SENT" },
		});
		expect(
			await service.reserve(
				actor,
				actor,
				`${actor}-1`,
				new Date(boundary.getTime() - 1),
			),
		).toBeNull();
		const next = await service.reserve(actor, actor, `${actor}-1`, boundary);
		expect(next?.subject).toBe("Changed subject");
		expect(next?.preferenceVersion).toBe(2);
		if (!next) throw new Error("Missing next delivery fixture");
		let smtpCalls = 0;
		let smtpFailure: Error | null = null;
		let smtpGate: Promise<void> | null = null;
		let submissionStarted: (() => void) | null = null;
		const smtp = {
			async send(userId: string, draft: ZohoMailDraft) {
				smtpCalls++;
				expect(userId).toBe(actor);
				expect(draft.automaticReply).toBe(true);
				expect(draft.to).toEqual(["reverse@example.test"]);
				submissionStarted?.();
				if (smtpGate) await smtpGate;
				if (smtpFailure) throw smtpFailure;
				return {
					messageId: draft.messageId ?? "",
					from: email,
					to: draft.to,
					subject: draft.subject,
				};
			},
		} as unknown as ZohoSmtpService;
		const runner = new MailAutoReplyRunnerService(db, leases, smtp);
		process.env.MAIL_SENDING_ENABLED = "false";
		expect(await runner.run(next.id)).toBe(false);
		expect(smtpCalls).toBe(0);
		process.env.MAIL_SENDING_ENABLED = "true";
		let releaseSubmission: () => void = () => {};
		smtpGate = new Promise<void>((resolve) => {
			releaseSubmission = resolve;
		});
		const smtpEntered = new Promise<void>((resolve) => {
			submissionStarted = resolve;
		});
		const secondRunner = new MailAutoReplyRunnerService(
			db,
			new MailAutoReplyLeaseService(db),
			smtp,
		);
		const concurrentRuns = [runner.run(next.id), secondRunner.run(next.id)];
		try {
			await smtpEntered;
			expect(await Promise.race(concurrentRuns)).toBe(false);
			expect(smtpCalls).toBe(1);
			const inFlight = await db.mailAutoReplyDelivery.findUniqueOrThrow({
				where: { id: next.id },
			});
			expect(inFlight.status).toBe("SENDING");
			expect(inFlight.attemptId).not.toBeNull();
		} finally {
			releaseSubmission();
		}
		expect((await Promise.all(concurrentRuns)).sort()).toEqual([false, true]);
		smtpGate = null;
		submissionStarted = null;
		expect(
			(
				await db.mailAutoReplyDelivery.findUniqueOrThrow({
					where: { id: next.id },
				})
			).status,
		).toBe("SENT");
		const acceptedDelivery = await db.mailAutoReplyDelivery.findUniqueOrThrow({
			where: { id: next.id },
		});
		if (!acceptedDelivery.attemptId)
			throw new Error("Missing accepted attempt");
		expect(
			(
				await db.emailSendAttempt.findUniqueOrThrow({
					where: { id: acceptedDelivery.attemptId },
				})
			).accepted,
		).toEqual(["reverse@example.test"]);
		expect(await runner.run(next.id)).toBe(false);
		const processDelivery = await db.mailAutoReplyDelivery.create({
			data: {
				mailboxAccountId: actor,
				sourceMessageId: `${actor}-9`,
				recipient: "reverse@example.test",
				subject: "Process fixture",
				body: "Process fixture",
				preferenceVersion: 2,
			},
		});
		let signalProcessSending: () => void = () => {};
		const processSending = new Promise<void>((resolve) => {
			signalProcessSending = resolve;
		});
		const runWorkerPath = new URL(
			"./support/mail-auto-reply-run-worker.ts",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1");
		const startProcessRunner = (deliveryId = processDelivery.id) => {
			const child = spawn(process.execPath, [runWorkerPath, deliveryId], {
				windowsHide: true,
				env: {
					...process.env,
					AUTO_REPLY_RUN_TEST: "isolated",
					MAIL_SENDING_ENABLED: "true",
				},
				stdio: ["pipe", "pipe", "pipe"],
			});
			let entered = false;
			let buffer = "";
			let result: { ran: boolean; calls: number } | undefined;
			child.stderr.resume();
			const finished = new Promise<{ ran: boolean; calls: number }>(
				(resolve, reject) => {
					const timeout = setTimeout(() => {
						child.kill();
						reject(new Error("Isolated runner timeout"));
					}, 10000);
					child.stdout.on("data", (chunk) => {
						buffer += chunk.toString();
						const lines = buffer.split("\n");
						buffer = lines.pop() ?? "";
						for (const line of lines) {
							const message = JSON.parse(line);
							if (message.stage === "sending") {
								entered = true;
								signalProcessSending();
							}
							if (
								message.stage === "finished" &&
								typeof message.ran === "boolean" &&
								Number.isInteger(message.calls)
							)
								result = { ran: message.ran, calls: message.calls };
						}
					});
					child.once("error", (error) => {
						clearTimeout(timeout);
						reject(error);
					});
					child.once("close", (code) => {
						clearTimeout(timeout);
						if (code === 0 && result) resolve(result);
						else reject(new Error("Isolated runner failed"));
					});
				},
			);
			return { child, finished, entered: () => entered };
		};
		const workers = [startProcessRunner(), startProcessRunner()];
		try {
			await processSending;
			expect(
				(await Promise.race(workers.map((worker) => worker.finished))).ran,
			).toBe(false);
			const sending = await db.mailAutoReplyDelivery.findUniqueOrThrow({
				where: { id: processDelivery.id },
			});
			expect(sending.status).toBe("SENDING");
			expect(sending.attemptId).not.toBeNull();
		} finally {
			for (const worker of workers)
				if (worker.entered()) worker.child.stdin.end("release\n");
		}
		const processResults = await Promise.all(
			workers.map((worker) => worker.finished),
		);
		expect(processResults.map((result) => result.ran).sort()).toEqual([
			false,
			true,
		]);
		expect(
			processResults.reduce((count, result) => count + result.calls, 0),
		).toBe(1);
		const processSent = await db.mailAutoReplyDelivery.findUniqueOrThrow({
			where: { id: processDelivery.id },
		});
		expect(processSent.status).toBe("SENT");
		expect(processSent.leaseId).toBeNull();
		if (!processSent.attemptId) throw new Error("Missing process attempt");
		expect(
			(
				await db.emailSendAttempt.findUniqueOrThrow({
					where: { id: processSent.attemptId },
				})
			).outcome,
		).toBe("ACCEPTED");
		const interruptedDelivery = await db.mailAutoReplyDelivery.create({
			data: {
				mailboxAccountId: actor,
				sourceMessageId: `${actor}-10`,
				recipient: "reverse@example.test",
				subject: "Interrupted process fixture",
				body: "Interrupted process fixture",
				preferenceVersion: 2,
			},
		});
		const interruptedSending = new Promise<void>((resolve) => {
			signalProcessSending = resolve;
		});
		const interruptedWorker = startProcessRunner(interruptedDelivery.id);
		const interruptedResult = interruptedWorker.finished.then(
			() => "finished",
			() => "interrupted",
		);
		try {
			await interruptedSending;
			const submitting = await db.mailAutoReplyDelivery.findUniqueOrThrow({
				where: { id: interruptedDelivery.id },
			});
			expect(submitting.status).toBe("SENDING");
			expect(submitting.attemptId).not.toBeNull();
		} finally {
			interruptedWorker.child.kill();
			await interruptedResult;
		}
		expect(await interruptedResult).toBe("interrupted");
		await db.mailAutoReplyDelivery.update({
			where: { id: interruptedDelivery.id },
			data: { leaseUntil: new Date(Date.now() - 1000) },
		});
		expect(await leases.recoverExpired()).toEqual({
			uncertain: 1,
			retryable: 0,
		});
		const interrupted = await db.mailAutoReplyDelivery.findUniqueOrThrow({
			where: { id: interruptedDelivery.id },
		});
		expect(interrupted.status).toBe("UNKNOWN");
		expect(interrupted.leaseId).toBeNull();
		if (!interrupted.attemptId) throw new Error("Missing interrupted attempt");
		expect(
			(
				await db.emailSendAttempt.findUniqueOrThrow({
					where: { id: interrupted.attemptId },
				})
			).outcome,
		).toBe("UNKNOWN");
		const callsBeforeRecoveryRun = smtpCalls;
		expect(await runner.run(interrupted.id)).toBe(false);
		expect(smtpCalls).toBe(callsBeforeRecoveryRun);
		expect(await leases.recoverExpired()).toEqual({
			uncertain: 0,
			retryable: 0,
		});
		for (const [index, failure, expected] of [
			[4, new MailSubmissionError("rejected"), "FAILED"],
			[5, new Error("Connection lost"), "UNKNOWN"],
		] as const) {
			const row = await db.mailAutoReplyDelivery.create({
				data: {
					mailboxAccountId: actor,
					sourceMessageId: `${actor}-${index}`,
					recipient: "reverse@example.test",
					subject: "Fixture",
					body: "Fixture",
					preferenceVersion: 2,
				},
			});
			smtpFailure = failure;
			expect(await runner.run(row.id)).toBe(true);
			expect(
				(
					await db.mailAutoReplyDelivery.findUniqueOrThrow({
						where: { id: row.id },
					})
				).status,
			).toBe(expected);
		}
		await db.mailAutoReplyPreference.update({
			where: { mailboxAccountId: actor },
			data: { enabled: false, enabledAt: null },
		});
		const canceled = await db.mailAutoReplyDelivery.create({
			data: {
				mailboxAccountId: actor,
				sourceMessageId: `${actor}-6`,
				recipient: "reverse@example.test",
				subject: "Fixture",
				body: "Fixture",
				preferenceVersion: 2,
			},
		});
		expect(await runner.run(canceled.id)).toBe(false);
		expect(
			(
				await db.mailAutoReplyDelivery.findUniqueOrThrow({
					where: { id: canceled.id },
				})
			).status,
		).toBe("CANCELED");
		expect(smtpCalls).toBe(3);
		const historyService = new MailDelivery(db, {
			async recordOutbound() {
				throw new Error("Unexpected provider archive in history test");
			},
		});
		const history = await historyService.history(actor);
		const acceptedHistory = history.items.find(
			(item) => item.id === acceptedDelivery.attemptId,
		);
		expect(acceptedHistory?.automaticReply).toBe(true);
		expect(acceptedHistory?.outcome).toBe("ACCEPTED");
		expect(acceptedHistory?.subject).toBe("Changed subject");
		expect(acceptedHistory?.contentHidden).toBe(false);
		expect(
			(await historyService.detail(acceptedDelivery.attemptId, actor)).body,
		).toBe("Changed body");
		const uncertainDelivery = await db.mailAutoReplyDelivery.findUniqueOrThrow({
			where: {
				mailboxAccountId_sourceMessageId: {
					mailboxAccountId: actor,
					sourceMessageId: `${actor}-5`,
				},
			},
		});
		if (!uncertainDelivery.attemptId)
			throw new Error("Missing uncertain attempt fixture");
		const uncertainAttempt = await db.emailSendAttempt.findUniqueOrThrow({
			where: { id: uncertainDelivery.attemptId },
		});
		const recovery = new Proxy(historyService, {
			get(target, property) {
				return property === "archive"
					? async () => {
							throw new ForbiddenException(
								"Fixture archive intentionally unavailable",
							);
						}
					: Reflect.get(target, property);
			},
		});
		expect(
			await recovery.recover(
				{
					attemptId: uncertainAttempt.id,
					version: uncertainAttempt.version,
					action: "confirm-sent",
					acknowledgment: "VERIFIED_ALL_RECIPIENTS",
				},
				actor,
			),
		).toEqual({ outcome: "ACCEPTED" });
		expect(
			(
				await db.mailAutoReplyDelivery.findUniqueOrThrow({
					where: { id: uncertainDelivery.id },
				})
			).status,
		).toBe("SENT");
		expect(
			(
				await db.emailSendAttempt.findUniqueOrThrow({
					where: { id: uncertainAttempt.id },
				})
			).resolution,
		).toBe("OWNER_CONFIRMED_ACCEPTED");
		const reenabledAt = new Date();
		await db.mailAutoReplyPreference.update({
			where: { mailboxAccountId: actor },
			data: { enabled: true, enabledAt: reenabledAt },
		});
		expect(
			await service.reserve(actor, actor, `${actor}-2`, reenabledAt),
		).toBeNull();
		const obsolete = await db.mailAutoReplyDelivery.create({
			data: {
				mailboxAccountId: actor,
				sourceMessageId: `${actor}-2`,
				recipient: "reverse@example.test",
				subject: "Old window",
				body: "Old window",
				preferenceVersion: 2,
				createdAt: new Date(reenabledAt.getTime() - 1),
			},
		});
		expect(await runner.run(obsolete.id)).toBe(false);
		expect(
			(
				await db.mailAutoReplyDelivery.findUniqueOrThrow({
					where: { id: obsolete.id },
				})
			).status,
		).toBe("CANCELED");
		expect(smtpCalls).toBe(3);
		expect(
			await db.mailAutoReplyDelivery.count({
				where: { mailboxAccountId: actor },
			}),
		).toBe(9);
		expect(
			await service.reserve(
				actor,
				actor,
				`${actor}-0`,
				new Date(boundary.getTime() + 5 * 24 * 60 * 60_000),
			),
		).toBeNull();
	} finally {
		if (initialSending === undefined) delete process.env.MAIL_SENDING_ENABLED;
		else process.env.MAIL_SENDING_ENABLED = initialSending;
		await db.$transaction(async (tx) => {
			await tx.emailThread.deleteMany({ where: { id: actor } });
			await tx.accessAudit.deleteMany({ where: { actorId: actor } });
			await tx.user.deleteMany({ where: { id: actor } });
		});
		expect(
			await db.mailAutoReplyDelivery.count({
				where: { mailboxAccountId: actor },
			}),
		).toBe(0);
		expect(
			await db.mailAutoReplyRecipientState.count({
				where: { mailboxAccountId: actor },
			}),
		).toBe(0);
	}
}, 30_000);

test("auto reply persists, rejects stale concurrent saves and delegated configuration, and permits disabling unavailable senders", async () => {
	const actor = `auto-reply-${randomUUID()}`;
	const delegate = `${actor}-delegate`;
	const service = new MailAutoReplyService(db);
	try {
		await db.$transaction(async (tx) => {
			for (const id of [actor, delegate]) {
				await tx.user.create({
					data: { id, name: id, email: `${id}@example.invalid` },
				});
				await tx.member.create({
					data: {
						id,
						userId: id,
						organizationId: WORKSPACE_ID,
						role: "owner",
						createdAt: new Date(),
					},
				});
			}
			await tx.mailboxAccount.create({
				data: {
					id: actor,
					userId: actor,
					provider: "IMAP",
					email: `${actor}@example.invalid`,
					smtpHost: "smtp.example.invalid",
					encryptedPassword: "fixture-unusable-secret",
				},
			});
			await tx.mailboxAccountGrant.create({
				data: {
					mailboxAccountId: actor,
					recipientId: delegate,
					canRead: true,
					canSend: true,
				},
			});
		});
		const scope = { mailboxAccountId: actor };
		expect(await service.preference(actor, scope)).toEqual({
			enabled: false,
			subject: "",
			body: "",
			version: null,
		});
		const input = {
			...scope,
			expectedVersion: null,
			enabled: true,
			subject: "Away",
			body: "Back soon",
		};
		const brokenAudit = new Proxy(db, {
			get(target, key) {
				if (key !== "$transaction") return Reflect.get(target, key);
				return (
					callback: (tx: unknown) => Promise<unknown>,
					options: Parameters<Db["$transaction"]>[1],
				) =>
					target.$transaction(
						(tx) =>
							callback(
								new Proxy(tx, {
									get(transaction, property) {
										if (property !== "accessAudit")
											return Reflect.get(transaction, property);
										return new Proxy(transaction.accessAudit, {
											get(audit, operation) {
												if (operation !== "create")
													return Reflect.get(audit, operation);
												return () => {
													throw new Error("Injected auto reply audit failure");
												};
											},
										});
									},
								}),
							),
						options,
					);
			},
		});
		await expect(
			new MailAutoReplyService(brokenAudit).save(actor, input),
		).rejects.toThrow("Injected auto reply audit failure");
		expect(
			await db.mailAutoReplyPreference.count({
				where: { mailboxAccountId: actor },
			}),
		).toBe(0);
		expect(await db.accessAudit.count({ where: { actorId: actor } })).toBe(0);
		await expect(service.preference(delegate, scope)).rejects.toThrow(
			"只能配置本人邮箱",
		);
		await expect(service.save(delegate, input)).rejects.toThrow(
			"只能配置本人邮箱",
		);
		const saved = await service.save(actor, input);
		expect(saved.version).toBe(1);
		expect(await service.preference(actor, scope)).toEqual(saved);
		await expect(service.save(actor, input)).rejects.toThrow("设置已变化");
		expect(await service.save(actor, { ...input, expectedVersion: 1 })).toEqual(
			saved,
		);
		expect(await db.accessAudit.count({ where: { actorId: actor } })).toBe(1);
		const concurrent = await Promise.allSettled([
			service.save(actor, { ...input, expectedVersion: 1, subject: "Away A" }),
			service.save(actor, { ...input, expectedVersion: 1, subject: "Away B" }),
		]);
		expect(
			concurrent.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		expect(
			concurrent.filter((result) => result.status === "rejected"),
		).toHaveLength(1);
		expect((await service.preference(actor, scope)).version).toBe(2);
		const enabledBefore = await db.mailAutoReplyPreference.findUniqueOrThrow({
			where: { mailboxAccountId: actor },
		});
		expect(enabledBefore.enabledAt).not.toBeNull();
		const pending = await db.mailAutoReplyDelivery.create({
			data: {
				mailboxAccountId: actor,
				sourceMessageId: `${actor}-pending`,
				recipient: "pending@example.test",
				subject: "Away",
				body: "Away",
				preferenceVersion: 2,
			},
		});
		const claimed = await db.mailAutoReplyDelivery.create({
			data: {
				mailboxAccountId: actor,
				sourceMessageId: `${actor}-claimed`,
				recipient: "claimed@example.test",
				subject: "Away",
				body: "Away",
				preferenceVersion: 2,
				status: "SENDING",
				leaseId: "claimed-lease",
				leaseUntil: new Date(Date.now() + 60_000),
			},
		});
		const submitted = await db.mailAutoReplyDelivery.create({
			data: {
				mailboxAccountId: actor,
				sourceMessageId: `${actor}-submitted`,
				recipient: "submitted@example.test",
				subject: "Away",
				body: "Away",
				preferenceVersion: 2,
				status: "SENDING",
				leaseId: "submitted-lease",
				leaseUntil: new Date(Date.now() + 60_000),
				attemptId: "submitted-attempt",
			},
		});
		await expect(
			new MailAutoReplyService(brokenAudit).save(actor, {
				...input,
				expectedVersion: 2,
				enabled: false,
			}),
		).rejects.toThrow("Injected auto reply audit failure");
		expect(
			await db.mailAutoReplyPreference.findUniqueOrThrow({
				where: { mailboxAccountId: actor },
			}),
		).toEqual(enabledBefore);
		expect(
			(
				await db.mailAutoReplyDelivery.findUniqueOrThrow({
					where: { id: pending.id },
				})
			).status,
		).toBe("PENDING");
		expect(
			(
				await db.mailAutoReplyDelivery.findUniqueOrThrow({
					where: { id: claimed.id },
				})
			).leaseId,
		).toBe("claimed-lease");
		await db.mailboxAccount.update({
			where: { id: actor },
			data: { enabled: false },
		});
		await expect(
			service.save(actor, { ...input, expectedVersion: 2 }),
		).rejects.toThrow("cannot send");
		expect(
			(
				await service.save(actor, {
					...input,
					expectedVersion: 2,
					enabled: false,
				})
			).version,
		).toBe(3);
		expect(
			(
				await db.mailAutoReplyPreference.findUniqueOrThrow({
					where: { mailboxAccountId: actor },
				})
			).enabledAt,
		).toBeNull();
		for (const id of [pending.id, claimed.id]) {
			const canceled = await db.mailAutoReplyDelivery.findUniqueOrThrow({
				where: { id },
			});
			expect(canceled.status).toBe("CANCELED");
			expect(canceled.leaseId).toBeNull();
			expect(canceled.leaseUntil).toBeNull();
		}
		expect(
			await db.mailAutoReplyDelivery.findUniqueOrThrow({
				where: { id: submitted.id },
			}),
		).toEqual(submitted);
		await db.user.update({
			where: { id: actor },
			data: { disabledAt: new Date() },
		});
		await expect(service.preference(actor, scope)).rejects.toThrow("停用");
	} finally {
		await db.$transaction(async (tx) => {
			await tx.accessAudit.deleteMany({
				where: { actorId: { in: [actor, delegate] } },
			});
			await tx.user.deleteMany({ where: { id: { in: [actor, delegate] } } });
		});
		expect(
			await db.mailAutoReplyPreference.count({
				where: { mailboxAccountId: actor },
			}),
		).toBe(0);
	}
});
