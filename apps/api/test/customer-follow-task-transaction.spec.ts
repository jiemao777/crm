import { expect, test } from "bun:test";
import { Prisma } from "@crm/db";
import { ConflictException } from "@nestjs/common";
import {
	CustomerFollowTaskConcurrencyException,
	customerFollowTaskTransaction,
} from "../src/companies/customer-follow-task-transaction";

test("follow task transactions recover from serialization conflicts", async () => {
	let attempts = 0;
	const result = await customerFollowTaskTransaction(async () => {
		attempts++;
		if (attempts < 3)
			throw new Prisma.PrismaClientKnownRequestError("serialization", {
				code: "P2034",
				clientVersion: "test",
			});
		return "committed";
	});
	expect(result).toBe("committed");
	expect(attempts).toBe(3);
});

test("exhausted follow task conflicts retain their transient classification", async () => {
	for (const code of ["P2002", "P2034"]) {
		let attempts = 0;
		let failure: unknown;
		try {
			await customerFollowTaskTransaction(async () => {
				attempts++;
				throw new Prisma.PrismaClientKnownRequestError("concurrency", {
					code,
					clientVersion: "test",
				});
			});
		} catch (error) {
			failure = error;
		}
		expect(failure).toBeInstanceOf(CustomerFollowTaskConcurrencyException);
		expect(attempts).toBe(3);
	}
});

test("follow task configuration failures propagate without transaction retries", async () => {
	const failure = new ConflictException("configuration unavailable");
	let attempts = 0;
	let received: unknown;
	try {
		await customerFollowTaskTransaction(async () => {
			attempts++;
			throw failure;
		});
	} catch (error) {
		received = error;
	}
	expect(received).toBe(failure);
	expect(attempts).toBe(1);
});
