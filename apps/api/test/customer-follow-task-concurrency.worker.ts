import { db } from "@crm/db";
import { CustomerFollowTaskGenerationService } from "../src/companies/customer-follow-task-generation.service";
import { CustomerFollowTaskReconcileService } from "../src/companies/customer-follow-task-reconcile.service";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const target = new URL(process.env.DATABASE_URL ?? "");
requireOwnedCustomerDatabase();
const [mode, actor, taskId, time] = process.argv.slice(2);
if (!actor?.startsWith("follow-concurrent-") || !taskId || !time)
	throw new Error("Isolated worker arguments required");
try {
	const now = new Date(time);
	const result =
		mode === "generate"
			? await new CustomerFollowTaskGenerationService(db).generate(
					actor,
					actor,
					actor,
					now,
				)
			: mode === "reconcile"
				? await new CustomerFollowTaskReconcileService(db).reconcile(
						taskId,
						now,
					)
				: null;
	if (!result) throw new Error("Unknown worker operation");
	process.stdout.write(`FOLLOW_TASK_RESULT:${JSON.stringify(result)}\n`);
} finally {
	await db.$disconnect();
}
