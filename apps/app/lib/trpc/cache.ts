"use client";

import {
	partialMatchKey,
	type QueryClient,
	type QueryKey,
	useQueryClient,
} from "@tanstack/react-query";
import { useTRPC } from "./client";

type Settle = "all" | "record";

type Options = {
	settle?: Settle;
};

type RemovedRecord = { kind: "company" | "contact" | "deal"; id: string };

export type CrmCache = {
	partner(kind: "supplier" | "logistics"): Promise<void>;
	pdfSeals(): Promise<void>;
	pdfFiles(): Promise<void>;
	pdfSourceAttachments(): Promise<void>;
	company(id?: string, options?: Options): Promise<void>;
	contact(id?: string, options?: Options): Promise<void>;
	deal(id?: string, options?: Options): Promise<void>;
	removed(record: RemovedRecord): Promise<void>;
	activity(options?: Options): Promise<void>;
	google(options?: Options): Promise<void>;
	mailSharing(): Promise<void>;
	mailAccounts(): Promise<void>;
	mailSettings(): Promise<void>;
	mailOrganization(): Promise<void>;
	mailImport(): Promise<void>;
	drafts(): Promise<void>;
	mailDelivery(): Promise<void>;
	mailLibrary(): Promise<void>;
	mailWork(): Promise<void>;
	mailRefresh(outcome: "success" | "error"): Promise<void>;
	zoho(options?: Options): Promise<void>;
	settings(options?: Options): Promise<void>;
	workspace(options?: Options): Promise<void>;
	sso(options?: Options): Promise<void>;
	everything(): Promise<void>;
};

export function useCrmCache(): CrmCache {
	return createCrmCache(useTRPC(), useQueryClient());
}

export function createCrmCache(
	trpc: ReturnType<typeof useTRPC>,
	queryClient: QueryClient,
): CrmCache {
	const invalidate = (keys: QueryKey[]) =>
		queryClient.invalidateQueries({
			predicate: ({ queryKey }) =>
				keys.some((key) => partialMatchKey(queryKey, key)),
		});
	const run = (
		record: QueryKey[],
		rest: QueryKey[] = [],
		{ settle = "all" }: Options = {},
	): Promise<void> => {
		if (settle === "all") return invalidate([...record, ...rest]);
		if (rest.length) void invalidate(rest);
		return invalidate(record);
	};

	const activityKeys = () => [
		trpc.dashboard.tasks.pathKey(),
		trpc.activities.timeline.pathKey(),
		trpc.activities.timelineCounts.queryKey(),
		trpc.activities.myTasks.queryKey(),
	];

	const listKeys = () => [
		trpc.companies.list.queryKey(),
		trpc.contacts.list.queryKey(),
		trpc.deals.list.queryKey(),
		trpc.search.quick.queryKey(),
	];

	const mailWorkKeys = () => [
		trpc.dashboard.insights.pathKey(),
		trpc.mailWork.pathKey(),
		trpc.google.threads.pathKey(),
		trpc.google.thread.pathKey(),
		trpc.google.mailCounts.pathKey(),
	];

	const mailAccessKeys = () => [
		trpc.mailAccounts.pathKey(),
		...mailWorkKeys(),
		...activityKeys(),
		trpc.contacts.byId.pathKey(),
		trpc.dashboard.summary.pathKey(),
	];

	const deliveryKeys = () => [
		...mailWorkKeys(),
		trpc.mailAutomation.jobsList.pathKey(),
		trpc.mailAutomation.trackingList.pathKey(),
		trpc.google.sendAttempts.pathKey(),
		trpc.google.sendHistory.pathKey(),
		trpc.google.sendAttempt.pathKey(),
		trpc.google.drafts.pathKey(),
		trpc.google.draft.pathKey(),
		...activityKeys(),
		...listKeys(),
		trpc.contacts.byId.pathKey(),
		trpc.dashboard.summary.pathKey(),
	];

	const connectionKeys = () => [
		...activityKeys(),
		...listKeys(),
		trpc.companies.byId.queryKey(),
		trpc.contacts.byId.queryKey(),
		trpc.dashboard.summary.queryKey(),
	];

	return {
		partner: (kind) =>
			run(
				[
					kind === "supplier"
						? trpc.suppliers.pathKey()
						: trpc.shipments.pathKey(),
					trpc.partnerReviews.list.pathKey(),
					trpc.purchaseOrders.options.pathKey(),
					trpc.paymentRequests.options.pathKey(),
				],
				[],
			),
		pdfSeals: () => run([trpc.pdfTools.seals.list.pathKey()], []),
		pdfFiles: () => run([trpc.pdfTools.list.pathKey()], []),
		pdfSourceAttachments: () =>
			run(
				[
					trpc.companies.documentList.pathKey(),
					trpc.customerPool.documentList.pathKey(),
					trpc.suppliers.detail.pathKey(),
					trpc.paymentRequests.detail.pathKey(),
				],
				[],
			),
		company: (id, options) =>
			run(
				[
					id
						? trpc.companies.byId.queryKey({ id })
						: trpc.companies.byId.queryKey(),
				],
				[
					...listKeys(),
					trpc.companies.duplicates.queryKey(),
					trpc.companies.customerNumberPreview.queryKey(),
					trpc.contacts.byId.queryKey(),
					trpc.deals.byId.queryKey(),
					trpc.dashboard.summary.queryKey(),
				],
				options,
			),

		contact: (id, options) =>
			run(
				[
					id
						? trpc.contacts.byId.queryKey({ id })
						: trpc.contacts.byId.queryKey(),
				],
				[
					...listKeys(),
					trpc.companies.byId.queryKey(),
					trpc.deals.byId.queryKey(),
				],
				options,
			),

		deal: (id, options) =>
			run(
				[id ? trpc.deals.byId.queryKey({ id }) : trpc.deals.byId.queryKey()],
				[
					...listKeys(),
					trpc.companies.byId.queryKey(),
					trpc.deals.orders.pathKey(),
					...activityKeys(),
					trpc.dashboard.summary.queryKey(),
				],
				options,
			),

		removed: ({ kind, id }) => {
			const goneKey = {
				company: trpc.companies.byId,
				contact: trpc.contacts.byId,
				deal: trpc.deals.byId,
			}[kind].queryKey({ id });
			const gone = JSON.stringify(goneKey);

			for (const record of [
				trpc.companies.byId,
				trpc.contacts.byId,
				trpc.deals.byId,
			]) {
				void queryClient.invalidateQueries({
					queryKey: record.queryKey(),
					predicate: (query) => JSON.stringify(query.queryKey) !== gone,
				});
			}

			void queryClient.invalidateQueries({
				queryKey: goneKey,
				exact: true,
				refetchType: "none",
			});

			return run(
				[...listKeys(), ...activityKeys(), trpc.dashboard.summary.queryKey()],
				[],
			);
		},

		activity: (options) =>
			run(
				[...activityKeys(), trpc.companies.schedules.pathKey()],
				[
					...listKeys(),
					trpc.companies.byId.queryKey(),
					trpc.contacts.byId.queryKey(),
					trpc.deals.byId.queryKey(),
					trpc.dashboard.summary.queryKey(),
				],
				options,
			),

		mailRefresh: (outcome) =>
			run([
				trpc.google.status.queryKey(),
				trpc.google.zohoStatus.queryKey(),
				trpc.mailAccounts.pathKey(),
				...connectionKeys(),
				...(outcome === "success" ? deliveryKeys() : []),
			]),
		mailWork: () => run(mailWorkKeys()),
		mailLibrary: () =>
			run(
				[
					trpc.mailLibrary.settings.pathKey(),
					trpc.mailLibrary.templates.pathKey(),
					trpc.mailLibrary.template.pathKey(),
					trpc.mailLibrary.images.pathKey(),
				],
				[],
			),

		drafts: () =>
			run(
				[
					trpc.google.drafts.pathKey(),
					trpc.google.draft.pathKey(),
					trpc.google.sendAttempts.pathKey(),
				],
				[],
			),

		mailDelivery: () => run(deliveryKeys()),

		mailSharing: () =>
			run([...mailAccessKeys(), trpc.mailSharing.list.pathKey()]),

		mailAccounts: () =>
			run([
				...mailAccessKeys(),
				trpc.access.me.queryKey(),
				trpc.mailSettings.pathKey(),
				trpc.google.status.pathKey(),
				trpc.google.zohoStatus.pathKey(),
				trpc.google.draft.pathKey(),
				trpc.mailAutomation.pathKey(),
				trpc.mailSharing.pathKey(),
			]),
		mailSettings: () => run([trpc.mailSettings.pathKey()], []),
		mailOrganization: () =>
			run([trpc.mailOrganization.pathKey(), ...mailWorkKeys()]),
		mailImport: () =>
			run(
				[trpc.mailImport.pathKey()],
				[
					trpc.google.threads.pathKey(),
					trpc.google.thread.pathKey(),
					trpc.google.mailCounts.pathKey(),
					...activityKeys(),
					...listKeys(),
				],
			),
		google: (options) =>
			run(
				[trpc.google.status.queryKey(), trpc.mailAccounts.pathKey()],
				connectionKeys(),
				options,
			),

		zoho: (options) =>
			run(
				[trpc.google.zohoStatus.queryKey(), trpc.mailAccounts.pathKey()],
				connectionKeys(),
				options,
			),

		settings: (options) =>
			run(
				[
					trpc.settings.agentProviders.queryKey(),
					trpc.pdfTools.capabilities.queryKey(),
					trpc.settings.researchProvider.queryKey(),
				],
				[],
				options,
			),

		workspace: (options) =>
			run(
				[trpc.workspace.get.queryKey(), trpc.workspace.members.queryKey()],
				[],
				options,
			),

		sso: (options) =>
			run(
				[trpc.sso.list.pathKey()],
				[trpc.sso.settings.queryKey(), trpc.sso.signInOptions.queryKey()],
				options,
			),

		everything: () => queryClient.invalidateQueries(),
	};
}
