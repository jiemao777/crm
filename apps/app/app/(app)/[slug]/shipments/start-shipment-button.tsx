"use client";

import { Button } from "@crm/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { useShippingAccess, useShippingCopy } from "./shipping-ui";

export function StartShipmentButton({ orderId }: { orderId: string }) {
	const access = useShippingAccess("shipment");
	const copy = useShippingCopy();
	const trpc = useTRPC();
	const url = useWorkspaceUrl();
	const options = useQuery({
		...trpc.shipments.options.queryOptions({ orderId, pageSize: 1 }),
		enabled: access.read && access.create,
	});
	if (!access.create || !options.data?.canCreate || !options.data.items.length)
		return null;
	return (
		<Button asChild variant="outline">
			<Link
				href={url(`/shipments/create?orderId=${encodeURIComponent(orderId)}`)}
			>
				{copy("createShipment")}
			</Link>
		</Button>
	);
}
