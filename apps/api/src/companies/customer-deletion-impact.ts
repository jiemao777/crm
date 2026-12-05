import type { Prisma } from "@crm/db";
import {
	customerDocumentStoragePath,
	customerDocumentStorageRoot,
	inspectCustomerDocumentStorageMetadata,
} from "./customer-document-storage";

export async function customerDeletionLinkedInventory(
	tx: Prisma.TransactionClient,
	companyId: string,
) {
	const [row] = await tx.$queryRaw<Array<Record<string, bigint>>>`
		WITH contacts AS (SELECT id FROM contact WHERE "companyId"=${companyId}),
		deals AS (SELECT id FROM deal WHERE "companyId"=${companyId}),
		orders AS (SELECT id FROM "salesOrder" WHERE "companyId"=${companyId}),
		threads AS (SELECT id FROM "emailThread" WHERE "companyId"=${companyId} OR "contactId" IN (SELECT id FROM contacts) OR "dealId" IN (SELECT id FROM deals)),
		calendar AS (SELECT id FROM "calendarEvent" WHERE "companyId"=${companyId} OR "contactId" IN (SELECT id FROM contacts)),
		schedules AS (SELECT id FROM "customerSchedule" WHERE "companyId"=${companyId}),
		documents AS (SELECT d.* FROM "customerDocument" d WHERE d."companyId"=${companyId} OR d."sourceOrderId" IN (SELECT id FROM orders) OR EXISTS (SELECT 1 FROM "customerScheduleAttachment" a WHERE a."documentId"=d.id AND a."scheduleId" IN (SELECT id FROM schedules)))
		SELECT
		(SELECT count(*) FROM contacts) AS contacts,
		(SELECT count(*) FROM deals) AS deals,
		(SELECT count(*) FROM quotation WHERE "companyId"=${companyId}) AS quotations,
		(SELECT count(*) FROM sample WHERE "companyId" = ${companyId}) AS samples,
		(SELECT count(*) FROM orders) AS orders,
		(SELECT count(*) FROM "salesOrderItem" WHERE "orderId" IN (SELECT id FROM orders)) AS "orderItems",
		(SELECT count(*) FROM payment WHERE "orderId" IN (SELECT id FROM orders)) AS payments,
		(SELECT count(*) FROM shipment WHERE "companyId"=${companyId}) AS shipments,
		(SELECT count(*) FROM receipt WHERE "companyId"=${companyId}) AS receipts,
		(SELECT count(*) FROM "shipmentOrder" WHERE "orderId" IN (SELECT id FROM orders)) AS "shipmentOrders",
		(SELECT count(*) FROM "shipmentItem" WHERE "orderId" IN (SELECT id FROM orders)) AS "shipmentItems",
		(SELECT count(*) FROM "purchaseOrderItem" p JOIN "salesOrderItem" s ON s.id=p."salesOrderItemId" WHERE s."orderId" IN (SELECT id FROM orders)) AS "purchaseItems",
		(SELECT count(*) FROM "paymentRequestOrder" WHERE "salesOrderId" IN (SELECT id FROM orders)) AS "paymentRequestOrders",
		(SELECT count(*) FROM "receiptAllocation" WHERE "salesOrderId" IN (SELECT id FROM orders)) AS "receiptAllocations",
		(SELECT count(*) FROM "fumengTradeAttachment" WHERE "salesOrderId" IN (SELECT id FROM orders)) AS "tradeAttachments",
		(SELECT count(*) FROM threads) AS "mailThreads",
		(SELECT count(*) FROM "emailMessage" WHERE "threadId" IN (SELECT id FROM threads)) AS "mailMessages",
		(SELECT count(*) FROM calendar) AS "calendarEvents",
		(SELECT count(*) FROM activity WHERE "companyId"=${companyId} OR "contactId" IN (SELECT id FROM contacts) OR "dealId" IN (SELECT id FROM deals) OR "emailThreadId" IN (SELECT id FROM threads) OR "calendarEventId" IN (SELECT id FROM calendar)) AS activities,
		(SELECT count(*) FROM "agentTask" WHERE "companyId"=${companyId} OR "contactId" IN (SELECT id FROM contacts) OR "dealId" IN (SELECT id FROM deals) OR "emailThreadId" IN (SELECT id FROM threads)) AS "agentTasks",
		(SELECT count(*) FROM schedules) AS schedules,
		(SELECT count(*) FROM documents) AS documents,
		(SELECT count(DISTINCT "storageKey") FROM documents WHERE status::text<>'DELETED') AS "storedDocumentKeys",
		(SELECT coalesce(sum("byteSize"),0)::bigint FROM documents WHERE status::text<>'DELETED') AS "storedDocumentBytes",
		(SELECT count(*) FROM documents WHERE "companyId" IS DISTINCT FROM ${companyId}) AS "documentsOwnedElsewhere"
	`;
	if (!row) throw new Error("Customer linked inventory unavailable");
	const root = customerDocumentStorageRoot();
	const storage = {
		available: !!root,
		inspected: 0,
		present: 0,
		missing: 0,
		invalid: 0,
		unreadable: 0,
		hasMore: false,
		integrityVerified: false as const,
	};
	if (root) {
		const documents = await tx.$queryRaw<
			Array<{ storageKey: string; byteSize: bigint }>
		>`
			SELECT d."storageKey",d."byteSize" FROM "customerDocument" d
			WHERE d."companyId"=${companyId}
			OR EXISTS (SELECT 1 FROM "salesOrder" o WHERE o.id=d."sourceOrderId" AND o."companyId"=${companyId})
			OR EXISTS (SELECT 1 FROM "customerScheduleAttachment" a JOIN "customerSchedule" s ON s.id=a."scheduleId" WHERE a."documentId"=d.id AND s."companyId"=${companyId})
			ORDER BY d.id LIMIT 1001
		`;
		storage.hasMore = documents.length > 1000;
		for (const document of documents.slice(0, 1000)) {
			storage.inspected++;
			try {
				customerDocumentStoragePath(root, document.storageKey);
			} catch {
				storage.invalid++;
				continue;
			}
			try {
				const result = await inspectCustomerDocumentStorageMetadata(
					root,
					document.storageKey,
					document.byteSize,
				);
				if (result === "MISSING") storage.missing++;
				else if (result === "INVALID") storage.invalid++;
				else storage.present++;
			} catch {
				storage.unreadable++;
			}
		}
	}
	return {
		counts: Object.fromEntries(
			Object.entries(row).map(([name, count]) => [name, count.toString()]),
		),
		coverage:
			"CUSTOMER_CONTACT_DEAL_MAIL_SCHEDULE_ORDER_DOCUMENT_LINKS" as const,
		storageVerified: false as const,
		storage,
	};
}
