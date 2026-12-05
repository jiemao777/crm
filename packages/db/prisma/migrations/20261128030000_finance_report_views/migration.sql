BEGIN;

CREATE VIEW "receiptBalance" AS
SELECT r.id, CASE WHEN r."voidedAt" IS NULL THEN a.allocated ELSE 0 END AS allocated,
       CASE WHEN r."voidedAt" IS NULL THEN r.amount - a.allocated ELSE 0 END AS unallocated
FROM receipt r
CROSS JOIN LATERAL (
    SELECT coalesce(sum("receiptAmount"), 0) AS allocated
    FROM "receiptAllocation" WHERE "receiptId" = r.id AND "paymentId" IS NOT NULL
) a;

CREATE VIEW "financeSalesBalance" AS
SELECT o.id, o."totalAmount", o."importedOutstandingCny", rate.value AS rate,
       p.received, p."nextExpectedAt", round(o."totalAmount" * rate.value / 100, 2) AS revenue,
       CASE WHEN rate.value IS NOT NULL THEN coalesce(o."importedReceivedCny", 0) + p.local_cny END AS received_cny,
       CASE WHEN rate.value IS NULL THEN NULL
            WHEN o."importedOutstandingCny" IS NOT NULL THEN o."importedOutstandingCny" - p.local_cny
            ELSE greatest(round(o."totalAmount" * rate.value / 100, 2) - coalesce(o."importedReceivedCny", 0) - p.local_cny, 0)
       END AS outstanding_cny
FROM "salesOrder" o
CROSS JOIN LATERAL (SELECT coalesce(o."exchangeRate", CASE WHEN upper(o.currency) = 'CNY' THEN 100 END) AS value) rate
CROSS JOIN LATERAL (
    SELECT coalesce(sum(amount) FILTER (WHERE "receivedAt" IS NOT NULL), 0) AS received,
           coalesce(sum(round(amount * rate.value / 100, 2)) FILTER (WHERE "receivedAt" IS NOT NULL), 0) AS local_cny,
           min("expectedAt") FILTER (WHERE "receivedAt" IS NULL) AS "nextExpectedAt"
    FROM payment WHERE "orderId" = o.id
) p
WHERE o."legacySource" IS NULL AND o.status NOT IN ('CANCELLED', 'DRAFT');

CREATE VIEW "financeReceivable" AS
SELECT b.id, CASE WHEN b."importedOutstandingCny" IS NOT NULL AND b.rate > 0
                  THEN round(b."totalAmount" - v.outstanding, 2) ELSE b.received END AS received,
       v.outstanding, round(b.outstanding_cny, 2) AS "outstandingCny", b."nextExpectedAt"
FROM "financeSalesBalance" b
CROSS JOIN LATERAL (
    SELECT CASE WHEN b."importedOutstandingCny" IS NOT NULL AND b.rate > 0 THEN round(b.outstanding_cny * 100 / b.rate, 2)
                ELSE greatest(b."totalAmount" - b.received, 0) END AS outstanding
) v WHERE v.outstanding > 0;

CREATE VIEW "financePayable" AS
SELECT po.id, s.requested, s.paid, round(s.paid_base, 2) AS "paidBase", balance.outstanding,
       round(balance.outstanding * po."baseTotalAmount" / nullif(po."totalAmount", 0), 2) AS "outstandingCny"
FROM "purchaseOrder" po
CROSS JOIN LATERAL (
    SELECT CASE WHEN count(*) = count(credit.requested) THEN coalesce(sum(credit.requested), 0) END AS requested,
           coalesce(sum(CASE WHEN credit.requested IS NOT NULL THEN round(credit.requested * p.paid / nullif(r.amount, 0), 4)
                             ELSE round(p.paid_base * 100 / nullif(po."exchangeRate", 0), 4) END), 0) AS paid,
           coalesce(sum(p.paid_base), 0) AS paid_base
    FROM "paymentRequest" r
    CROSS JOIN LATERAL (
        SELECT coalesce(sum(amount), 0) AS paid, coalesce(sum("baseAmount"), 0) AS paid_base
        FROM "supplierPayment" WHERE "paymentRequestId" = r.id AND "voidedAt" IS NULL
    ) p
    CROSS JOIN LATERAL (
        SELECT CASE WHEN r.currency = po.currency THEN r.amount
                    WHEN r."purchaseAmount" IS NOT NULL THEN r."purchaseAmount"
                    WHEN r.currency = 'CNY' THEN round(r.amount * 100 / nullif(po."exchangeRate", 0), 4)
                    WHEN p.paid = r.amount THEN round(p.paid_base * 100 / nullif(po."exchangeRate", 0), 4)
               END AS requested
    ) credit
    WHERE r."purchaseOrderId" = po.id AND r."legacySource" IS NULL AND r.status IN ('PENDING_APPROVAL', 'APPROVED', 'PAID')
) s
CROSS JOIN LATERAL (SELECT greatest(po."totalAmount" - s.paid, 0) AS outstanding) balance
WHERE po."legacySource" IS NULL AND po.status IN ('APPROVED','ORDERED','IN_TRANSIT','DELIVERED','COMPLETED') AND balance.outstanding > 0;

CREATE VIEW "financeProfit" AS
WITH purchase_totals AS (
    SELECT p.id, (SELECT sum(i."baseAmount") FROM "purchaseOrderItem" i WHERE i."purchaseOrderId" = p.id) AS base,
           (SELECT sum(sp."baseAmount") FROM "supplierPayment" sp JOIN "paymentRequest" pr ON pr.id = sp."paymentRequestId"
            WHERE pr."purchaseOrderId" = p.id AND pr."legacySource" IS NULL AND pr.status IN ('PENDING_APPROVAL','APPROVED','PAID')
              AND sp."voidedAt" IS NULL) AS paid
    FROM "purchaseOrder" p WHERE p."legacySource" IS NULL AND p.status IN ('APPROVED','ORDERED','IN_TRANSIT','DELIVERED','COMPLETED')
), costs AS (
    SELECT si."orderId", sum(pi."baseAmount") AS cost, sum(pt.paid * pi."baseAmount" / nullif(pt.base, 0)) AS paid
    FROM "salesOrderItem" si JOIN "purchaseOrderItem" pi ON pi."salesOrderItemId" = si.id
    JOIN purchase_totals pt ON pt.id = pi."purchaseOrderId" GROUP BY si."orderId"
), direct AS (
    SELECT l."salesOrderId", sum(sp."baseAmount") AS paid
    FROM "paymentRequestOrder" l JOIN "paymentRequest" pr ON pr.id = l."paymentRequestId"
    JOIN "supplierPayment" sp ON sp."paymentRequestId" = pr.id AND sp."voidedAt" IS NULL
    WHERE pr."purchaseOrderId" IS NULL AND pr."legacySource" IS NULL AND pr.status IN ('PENDING_APPROVAL','APPROVED','PAID')
      AND NOT EXISTS (SELECT 1 FROM "paymentRequestOrder" other WHERE other."paymentRequestId" = pr.id AND other.id <> l.id)
    GROUP BY l."salesOrderId"
)
SELECT b.id, b.revenue AS "revenueCny", v.cost AS "purchaseCostCny", b.revenue - v.cost AS "grossProfitCny",
       round((b.revenue - v.cost) * 100 / nullif(b.revenue, 0), 1) AS "grossMargin",
       round(b.received_cny, 2) AS "receivedCny", v.paid AS "paidCny", round(b.received_cny, 2) - v.paid AS "cashNetCny",
       c."orderId" IS NOT NULL AS "hasPurchase"
FROM "financeSalesBalance" b LEFT JOIN costs c ON c."orderId" = b.id LEFT JOIN direct d ON d."salesOrderId" = b.id
CROSS JOIN LATERAL (SELECT round(coalesce(c.cost, 0), 2) AS cost, round(coalesce(c.paid, 0) + coalesce(d.paid, 0), 2) AS paid) v;

COMMIT;
