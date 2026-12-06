"use client";

import Document from "@carbon/icons-react/es/Document";
import { Button } from "@crm/ui/components/button";
import { Icon } from "@crm/ui/components/icon";
import { useLanguage } from "@/lib/i18n";

import {
	type InquiryForPrint,
	type QuotationForPrint,
	renderQuotationHtml,
} from "./quotation-print-html";

export function PrintQuotationButton({
	inquiry,
	quotation,
}: {
	inquiry: InquiryForPrint;
	quotation: QuotationForPrint;
}) {
	const { t } = useLanguage();
	function handlePrint() {
		const win = window.open("", "_blank", "width=800,height=900");
		if (!win) return;

		win.document.write(renderQuotationHtml(inquiry, quotation));
		win.document.close();
		win.focus();
		setTimeout(() => {
			win.print();
			win.close();
		}, 300);
	}

	return (
		<Button
			type="button"
			size="sm"
			variant="outline"
			onClick={handlePrint}
			className="shrink-0"
		>
			<Icon icon={Document} data-icon="inline-start" />
			{t("quotation.exportPdf")}
		</Button>
	);
}
