"use client";

import { type QueryKey, useQueryClient } from "@tanstack/react-query";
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
	zoho(options?: Options): Promise<void>;
	settings(options?: Options): Promise<void>;
	workspace(options?: Options): Promise<void>;
	sso(options?: Options): Promise<void>;
	everything(): Promise<void>;
};

export function useCrmCache(): CrmCache {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	const run = (
		record: QueryKey[],
		rest: QueryKey[],
		{ settle = "all" }: Options = {},
	): Promise<void> => {
		const awaited = settle === "all" ? [...record, ...rest] : record;
		const behind = settle === "all" ? [] : rest;

		for (const queryKey of behind) {
			void queryClient.invalidateQueries({ queryKey });
		}

		return Promise.all(
			awaited.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
		).then(() => undefined);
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

		mailWork: () =>
			run(
				[
					trpc.dashboard.insights.pathKey(),
					trpc.mailWork.summary.pathKey(),
					trpc.mailWork.list.pathKey(),
					trpc.mailWork.detail.pathKey(),
					trpc.mailWork.assignees.pathKey(),
					trpc.mailWork.personalBaseline.pathKey(),
				],
				[
					trpc.google.threads.pathKey(),
					trpc.google.thread.pathKey(),
					trpc.google.mailCounts.pathKey(),
				],
			),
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

		mailDelivery: () =>
			run(
				[
					trpc.mailAutomation.jobsList.pathKey(),
					trpc.mailAutomation.trackingList.pathKey(),
					trpc.google.sendAttempts.pathKey(),
					trpc.google.sendHistory.pathKey(),
					trpc.mailWork.list.pathKey(),
					trpc.mailWork.detail.pathKey(),
					trpc.mailWork.pendingList.pathKey(),
					trpc.mailWork.summary.pathKey(),
					trpc.google.sendAttempt.pathKey(),
					trpc.google.drafts.pathKey(),
					trpc.google.draft.pathKey(),
					trpc.google.threads.pathKey(),
					trpc.google.thread.pathKey(),
					trpc.google.mailCounts.pathKey(),
				],
				[
					...activityKeys(),
					...listKeys(),
					trpc.contacts.byId.pathKey(),
					trpc.dashboard.summary.pathKey(),
				],
			),

		mailSharing: () =>
			run(
				[
					trpc.mailAccounts.pathKey(),
					trpc.mailSharing.list.pathKey(),
					trpc.mailWork.list.pathKey(),
					trpc.mailWork.detail.pathKey(),
					trpc.mailWork.assignees.pathKey(),
				],
				[
					trpc.google.threads.pathKey(),
					trpc.google.thread.pathKey(),
					trpc.google.mailCounts.pathKey(),
					...activityKeys(),
					trpc.contacts.byId.pathKey(),
					trpc.dashboard.summary.pathKey(),
				],
			),

		mailAccounts: () =>
			run(
				[
					trpc.mailAccounts.pathKey(),
					trpc.mailSettings.pathKey(),
					trpc.google.status.pathKey(),
					trpc.google.zohoStatus.pathKey(),
				],
				[
					trpc.google.threads.pathKey(),
					trpc.google.thread.pathKey(),
					trpc.google.mailCounts.pathKey(),
					trpc.google.draft.pathKey(),
					trpc.mailAutomation.pathKey(),
					trpc.mailSharing.pathKey(),
				],
			),
		mailSettings: () => run([trpc.mailSettings.pathKey()], []),
		mailOrganization: () =>
			run(
				[trpc.mailOrganization.pathKey()],
				[
					trpc.google.threads.pathKey(),
					trpc.google.thread.pathKey(),
					trpc.google.mailCounts.pathKey(),
				],
			),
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
				[
					...activityKeys(),
					...listKeys(),
					trpc.companies.byId.queryKey(),
					trpc.contacts.byId.queryKey(),
					trpc.dashboard.summary.queryKey(),
				],
				options,
			),

		zoho: (options) =>
			run(
				[trpc.google.zohoStatus.queryKey(), trpc.mailAccounts.pathKey()],
				[
					...activityKeys(),
					...listKeys(),
					trpc.companies.byId.queryKey(),
					trpc.contacts.byId.queryKey(),
					trpc.dashboard.summary.queryKey(),
				],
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
