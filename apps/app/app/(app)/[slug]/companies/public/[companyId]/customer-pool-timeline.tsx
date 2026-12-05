"use client";

import { CustomerOperationHistory } from "@/components/crm/customer-operation-history";

export function CustomerPoolTimeline({ companyId }: { companyId: string }) {
	return <CustomerOperationHistory companyId={companyId} publicPool />;
}
