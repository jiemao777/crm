import { afterEach, expect, mock, spyOn, test } from "bun:test";
import type { Db } from "@crm/db";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { ConversationService } from "../src/google/conversation.service";

afterEach(() => mock.restore());

function fixture(member = true) {
	const findMany = mock(async () => []);
	const count = mock(async () => 0);
	const database = {
		member: {
			findUnique: mock(async () => (member ? { role: "member" } : null)),
		},
		user: { findUnique: mock(async () => ({ disabledAt: null })) },
		emailMessage: { findMany, count },
	} as unknown as Db;
	const service = new ConversationService(database, {} as never, {} as never);
	return { service, findMany, count };
}

test("non-members cannot enumerate correspondence or attachment metadata", async () => {
	const { service, findMany, count } = fixture(false);
	await expect(
		service.correspondence(
			{ email: "buyer@example.com", page: 0, attachmentsOnly: true },
			"outsider",
		),
	).rejects.toBeInstanceOf(ForbiddenException);
	expect(findMany).not.toHaveBeenCalled();
	expect(count).not.toHaveBeenCalled();
});

test("revoked mail permission blocks correspondence before querying messages", async () => {
	spyOn(AccessService.prototype, "assert").mockRejectedValue(
		new ForbiddenException("revoked"),
	);
	const { service, findMany, count } = fixture();
	await expect(
		service.correspondence(
			{ email: "buyer@example.com", page: 0, attachmentsOnly: false },
			"member",
		),
	).rejects.toBeInstanceOf(ForbiddenException);
	expect(findMany).not.toHaveBeenCalled();
	expect(count).not.toHaveBeenCalled();
});
