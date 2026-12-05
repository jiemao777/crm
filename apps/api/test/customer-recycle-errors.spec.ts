import { expect, test } from "bun:test";
import { Prisma } from "@crm/db";
import { CustomerRecycleQualificationDenied } from "@crm/db/customer-recycle-authorization";
import { CustomerRecycleTransitionConflict } from "@crm/db/customer-recycle-transition";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { executeCustomerRecycle } from "../src/companies/customer-recycle.service";

test("recycle errors preserve permission and state conflict semantics", async () => {
	await expect(
		executeCustomerRecycle(async () => {
			throw new CustomerRecycleQualificationDenied();
		}),
	).rejects.toBeInstanceOf(ForbiddenException);
	await expect(
		executeCustomerRecycle(async () => {
			throw new CustomerRecycleTransitionConflict();
		}),
	).rejects.toBeInstanceOf(ConflictException);
	const failure = new Error("fixture unexpected failure");
	await expect(
		executeCustomerRecycle(async () => {
			throw failure;
		}),
	).rejects.toBe(failure);
});

test("serialization retries reuse the same operation and stop after three failures", async () => {
	const conflict = () =>
		new Prisma.PrismaClientKnownRequestError("Fixture serialization", {
			code: "P2034",
			clientVersion: "fixture",
		});
	let attempts = 0;
	expect(
		await executeCustomerRecycle(async () => {
			if (++attempts < 3) throw conflict();
			return "receipt";
		}),
	).toBe("receipt");
	expect(attempts).toBe(3);
	attempts = 0;
	await expect(
		executeCustomerRecycle(async () => {
			attempts++;
			throw conflict();
		}),
	).rejects.toBeInstanceOf(ConflictException);
	expect(attempts).toBe(3);
});
