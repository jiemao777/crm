import { SettingsContent } from "@crm/ui/components/settings-workspace";
import { createRoot } from "react-dom/client";
import { ProductsCatalog } from "../app/(app)/[slug]/products/products-catalog";
import { ProductConfiguration } from "../app/(app)/[slug]/products/settings/product-configuration";
import { TRPCReactProvider } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(
	<TRPCReactProvider>
		<SettingsContent>
			<h1>隔离产品验收</h1>
			{new URL(window.location.href).searchParams.has("configuration") ? (
				<ProductConfiguration />
			) : (
				<ProductsCatalog />
			)}
		</SettingsContent>
	</TRPCReactProvider>,
);
