"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { createMailPushRegistration } from "@/lib/mail-push";
import { useTRPC } from "@/lib/trpc/client";

export function MailPushRegistration({ slug }: { slug: string }) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const save = useMutation(trpc.mailPush.subscribe.mutationOptions());
	const forget = useMutation(trpc.mailPush.unsubscribe.mutationOptions());
	const [registration] = useState(() =>
		createMailPushRegistration({
			slug,
			publicKey: async () => {
				const options = trpc.mailPush.publicKey.queryOptions();
				try {
					return await client.fetchQuery({
						...options,
						staleTime: Number.POSITIVE_INFINITY,
						retry: false,
						gcTime: 0,
					});
				} finally {
					client.removeQueries({ queryKey: options.queryKey, exact: true });
				}
			},
			save: (input) => save.mutateAsync(input),
			forget: (endpoint) => forget.mutateAsync({ endpoint }),
		}),
	);
	useSyncExternalStore(
		registration.subscribe,
		registration.getSnapshot,
		registration.getServerSnapshot,
	);
	return null;
}
