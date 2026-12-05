ALTER TABLE "shipmentOrder"
    DROP CONSTRAINT "shipmentOrder_orderId_companyId_fkey",
    ADD CONSTRAINT "shipmentOrder_orderId_companyId_fkey"
    FOREIGN KEY ("orderId", "companyId") REFERENCES "salesOrder" ("id", "companyId")
    ON DELETE RESTRICT ON UPDATE NO ACTION DEFERRABLE INITIALLY IMMEDIATE;
