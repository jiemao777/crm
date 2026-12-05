CREATE INDEX "company_domain_idx" ON "company"("domain");
CREATE INDEX "contact_email_idx" ON "contact"("email");
DROP INDEX "company_domain_key";
DROP INDEX "contact_email_key";
