import { Button } from "@crm/ui/components/button";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CustomerBusinessTypeSettings } from "../app/(app)/[slug]/companies/settings/customer-business-type-settings";
import { CustomerPoolSettings } from "../app/(app)/[slug]/companies/settings/customer-pool-settings";
import { CustomerStageSettings } from "../app/(app)/[slug]/companies/settings/customer-stage-settings";
import { CustomerBulkFields } from "../components/crm/customer-bulk-fields";
import { CustomerBulkTags } from "../components/crm/customer-bulk-tags";
import { CustomerGroupEditor } from "../components/crm/customer-group-editor";
import { CustomerTagEditor } from "../components/crm/customer-tag-editor";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

function Fixture() {
	const [ids, setIds] = useState(["a", "b"]);
	const [pending, setPending] = useState(false);
	const [completed, setCompleted] = useState(0);
	return (
		<>
			<Button disabled={pending} onClick={() => setIds(["c"])}>
				更改选择
			</Button>
			<CustomerBulkTags
				companyIds={ids}
				disabled={pending}
				onPendingChange={setPending}
				onComplete={() => {
					setCompleted((value) => value + 1);
					setIds([]);
				}}
			/>
			<pre>{JSON.stringify({ ids, pending, completed })}</pre>
			<CustomerBulkFields
				companyIds={ids}
				disabled={pending}
				onPendingChange={setPending}
				onComplete={() => {
					setCompleted((value) => value + 1);
					setIds([]);
				}}
			/>
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(
	<TRPCReactProvider>
		<LanguageProvider initialLanguage="zh">
			{location.pathname === "/group-editor" ? (
				<CustomerGroupEditor
					companyId="a"
					groups={[{ id: "group-test", name: "测试分组" }]}
				/>
			) : location.pathname === "/tag-editor" ? (
				<CustomerTagEditor
					companyId="a"
					tags={[{ id: "company-tag", name: "公司标签" }]}
				/>
			) : location.pathname === "/public-pool" ? (
				<CustomerPoolSettings />
			) : location.pathname === "/stages" ? (
				<CustomerStageSettings />
			) : location.pathname === "/settings" ? (
				<CustomerBusinessTypeSettings />
			) : (
				<Fixture />
			)}
		</LanguageProvider>
	</TRPCReactProvider>,
);
