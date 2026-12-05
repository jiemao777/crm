import {
	type CustomerDuplicatePolicy,
	defaultCustomerDuplicatePolicy,
} from "@crm/db/customer-duplicate-policy";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CustomerDuplicateSettings } from "../components/crm/customer-duplicate-settings";
import { LanguageProvider } from "../lib/i18n";

function Fixture() {
	const [calls, setCalls] = useState<CustomerDuplicatePolicy[]>([]);
	const policy = defaultCustomerDuplicatePolicy("LEAD");
	return (
		<>
			<CustomerDuplicateSettings
				policy={policy}
				canManage={true}
				onSave={async (input) => {
					setCalls((current) => [...current, input]);
					return { ...input, version: input.version + 1 };
				}}
			/>
			<output>{JSON.stringify(calls)}</output>
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw Error("Missing settings fixture root");
createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<Fixture />
	</LanguageProvider>,
);
