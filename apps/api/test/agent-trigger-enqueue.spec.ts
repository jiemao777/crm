import { afterAll, afterEach, expect, it, mock, spyOn } from "bun:test";
import type { Db } from "@crm/db";
import { Logger } from "@nestjs/common";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";

const transaction = mock(async (): Promise<boolean> => {
	throw new Error("Unset queue failure fixture");
});
const databaseFixture = { $transaction: transaction } as unknown as Db;
const errorLog = spyOn(Logger.prototype, "error").mockImplementation(() => {});

afterEach(() => {
	transaction.mockReset();
});

it("propagates an enqueue failure to callers requiring durable company events", async () => {
	const failure = new Error("Queue unavailable");
	transaction.mockRejectedValue(failure);
	await expect(
		new AgentTriggerService(databaseFixture).companyCreated(
			"fixture-company",
			"Import",
			{
				requireEnqueue: true,
			},
		),
	).rejects.toBe(failure);
	expect(transaction).toHaveBeenCalledTimes(1);
});

it("propagates an enqueue failure to callers requiring durable contact events", async () => {
	const failure = new Error("Queue unavailable");
	transaction.mockRejectedValue(failure);
	await expect(
		new AgentTriggerService(databaseFixture).contactCreated(
			"fixture-contact",
			"Import",
			{
				requireEnqueue: true,
			},
		),
	).rejects.toBe(failure);
});

it("keeps a partially queued company event retryable when the second task cannot be queued", async () => {
	const failure = new Error("Profile queue unavailable");
	transaction.mockResolvedValueOnce(false).mockRejectedValueOnce(failure);
	await expect(
		new AgentTriggerService(databaseFixture).companyCreated(
			"fixture-company",
			"Import",
			{ requireEnqueue: true },
		),
	).rejects.toBe(failure);
	expect(transaction).toHaveBeenCalledTimes(2);
});

it("preserves best-effort behavior for existing company creation callers", async () => {
	transaction.mockRejectedValue(new Error("Queue unavailable"));
	await expect(
		new AgentTriggerService(databaseFixture).companyCreated("fixture-company"),
	).resolves.toBeUndefined();
	expect(transaction).toHaveBeenCalledTimes(2);
});

afterAll(() => {
	errorLog.mockRestore();
});
