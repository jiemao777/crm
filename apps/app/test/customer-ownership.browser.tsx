import { Button } from "@crm/ui/components/button";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CustomerOwnerTransfer } from "../components/crm/customer-owner-transfer";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

function Fixture() {
	const [selected, setSelected] = useState(
		new URLSearchParams(location.search).has("empty")
			? []
			: ["company-one", "company-two"],
	);
	const [pending, setPending] = useState(false);
	return (
		<>
			<Button
				disabled={pending}
				onClick={() => setSelected(["company-one", "company-two"])}
			>
				选中两客户
			</Button>
			<CustomerOwnerTransfer
				companyIds={selected}
				disabled={pending}
				onPendingChange={setPending}
				onComplete={() => setSelected([])}
			/>
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw new Error("Missing ownership fixture root");
createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<Fixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
