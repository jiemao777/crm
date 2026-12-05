import { db } from "@crm/db";
import { AccessService } from "../src/access/access.service";

const access = new AccessService(db);
const users = await db.user.findMany({
	where: { disabledAt: null },
	select: { id: true, email: true },
	orderBy: { email: "asc" },
});

const rows: Array<{
	email: string;
	role: string;
	enabled: boolean;
	productGrants: number;
	actions: string[];
	error?: string;
}> = [];

for (const user of users) {
	try {
		const effective = await access.effective(user.id);
		const product = effective.grants.filter(
			(grant) => grant.resource === "product",
		);
		rows.push({
			email: user.email,
			role: effective.systemRole,
			enabled: effective.enabled,
			productGrants: product.length,
			actions: [...new Set(product.map((grant) => grant.action))].sort(),
		});
	} catch (error) {
		rows.push({
			email: user.email,
			role: "-",
			enabled: false,
			productGrants: 0,
			actions: [],
			error: error instanceof Error ? error.message.slice(0, 80) : "unknown",
		});
	}
}

console.log(JSON.stringify(rows, null, 2));
await db.$disconnect();
