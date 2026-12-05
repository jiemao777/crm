"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { CloseReasonDialog } from "@/components/crm/stage-change";
import { DetailSheet } from "@/components/detail-sheet";
import { type RecordRef, recordKey, useRecordStack } from "./record-stack";

const CompanySheet = dynamic(() =>
	import("./company-sheet").then((module) => module.CompanySheet),
);
const ContactSheet = dynamic(() =>
	import("./contact-sheet").then((module) => module.ContactSheet),
);
const DealSheet = dynamic(() =>
	import("./deal-sheet").then((module) => module.DealSheet),
);

export function RecordSheetHost() {
	const { stack, top, closeAll } = useRecordStack();

	const [shown, setShown] = useState<RecordRef | null>(top);
	if (top && (!shown || recordKey(shown) !== recordKey(top))) {
		setShown(top);
	}

	return (
		<>
			<DetailSheet
				size={shown?.kind === "company" ? "customer" : "workspace"}
				open={stack.length > 0}
				onOpenChange={(next) => {
					if (!next) closeAll();
				}}
			>
				{shown?.kind === "company" ? (
					<CompanySheet key={recordKey(shown)} companyId={shown.id} />
				) : null}

				{shown?.kind === "contact" ? (
					<ContactSheet key={recordKey(shown)} contactId={shown.id} />
				) : null}

				{shown?.kind === "deal" ? (
					<DealSheet key={recordKey(shown)} dealId={shown.id} />
				) : null}
			</DetailSheet>

			<CloseReasonDialog />
		</>
	);
}
