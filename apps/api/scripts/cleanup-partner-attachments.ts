import { db } from "@crm/db";
import { cleanupExpiredPartnerAttachments } from "../src/partner-reviews/partner-attachment";

try {
	let count = 0,
		batch = 0;
	do {
		batch = await cleanupExpiredPartnerAttachments(db);
		count += batch;
	} while (batch === 100);
	console.log("已处理过期附件：" + count);
} finally {
	await db.$disconnect();
}
