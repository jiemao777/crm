import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
	type CustomerExportColumn,
	CustomerExportOptions,
} from "../components/crm/customer-export-options";
import {
	clearCustomerExportRequest,
	prepareCustomerExportRequest,
} from "../lib/customer-export-request";
import { LanguageProvider } from "../lib/i18n";

function Fixture() {
	const [calls, setCalls] = useState<CustomerExportColumn[][]>([]);
	const [requests, setRequests] = useState<string[]>([]);
	const queued = new URL(window.location.href).searchParams.has("queued");
	const download = async (columns: CustomerExportColumn[]) => {
		const selection = {
			ids: ["fixture-customer-one", "fixture-customer-two"],
			columns,
			language: "zh" as const,
		};
		const request = queued
			? await prepareCustomerExportRequest("fixture-export-browser", selection)
			: null;
		if (request) setRequests((current) => [...current, request.requestId]);
		setCalls((current) => [...current, columns]);
		await new Promise((resolve) => setTimeout(resolve, 1500));
		if (queued && request && calls.length > 0) {
			await clearCustomerExportRequest(
				"fixture-export-browser",
				selection,
				request.requestId,
			);
			return true;
		}
		throw new Error("隔离导出失败：用于验证保留字段选择");
	};
	return (
		<>
			<CustomerExportOptions
				mode={queued ? "queued" : "immediate"}
				count={2}
				disabled={false}
				canExportContacts={
					!new URL(window.location.href).searchParams.has("no-contact")
				}
				onDownload={download}
			/>
			<pre>{JSON.stringify({ calls, requests, database: "none" })}</pre>
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<Fixture />
	</LanguageProvider>,
);
