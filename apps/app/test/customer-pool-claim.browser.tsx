import { Button } from "@crm/ui/components/button";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CustomerPoolClaim } from "../components/crm/customer-pool-claim";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

function Fixture() {
	const [allowed, setAllowed] = useState(true);
	return (
		<>
			<Button onClick={() => setAllowed((value) => !value)}>
				{allowed ? "切换只读" : "切换可领取"}
			</Button>
			<CustomerPoolClaim
				companyId="fixture"
				version={2}
				workspaceSlug="ingcho"
				allowed={allowed}
			/>
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<AppRouterContext.Provider
				value={{
					back: () => history.back(),
					forward: () => history.forward(),
					refresh: () => location.reload(),
					push: (href) => location.assign(href),
					replace: (href) => location.replace(href),
					prefetch: async () => {},
				}}
			>
				<Fixture />
			</AppRouterContext.Provider>
		</TRPCReactProvider>
	</LanguageProvider>,
);
