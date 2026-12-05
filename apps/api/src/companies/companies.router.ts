import { customerAnalysisInput } from "@crm/db/customer-analysis";
import { Inject } from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import { z } from "zod";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	aiExtractInput,
	companyBulkFollowInput,
	companyCreateInput,
	companyCreationPoolGroupsInput,
	companyFollowInput,
	companyIdInput,
	companyListInput,
	companyLookupInput,
	companyMergeBatchInput,
	companyMergeBatchPreviewInput,
	companyMergeInput,
	companyOptionsInput,
	companyUpdateArgs,
	setPrimaryContactInput,
} from "./companies.contracts";
import { CompaniesService } from "./companies.service";
import { CustomerAnalysisService } from "./customer-analysis.service";
import {
	customerBulkFieldInput,
	customerBulkPoolGroupOptionsInput,
} from "./customer-bulk-fields.contracts";
import { CustomerBulkFieldsService } from "./customer-bulk-fields.service";
import {
	customerBulkFollowUpInput,
	customerFollowUpMentionReadInput,
	customerFollowUpSnippetsInput,
} from "./customer-bulk-follow-up.contracts";
import { CustomerBulkFollowUpService } from "./customer-bulk-follow-up.service";
import {
	customerCommunicationAnalyticsInput,
	customerCommunicationReportInput,
} from "./customer-communication-analytics.contracts";
import { CustomerCommunicationAnalyticsService } from "./customer-communication-analytics.service";
import {
	customerDocumentListInput,
	customerDocumentMoveInput,
	customerDocumentSelectionInput,
} from "./customer-documents.contracts";
import { CustomerDocumentsService } from "./customer-documents.service";
import { customerDuplicateSearchInput } from "./customer-duplicate-search.contracts";
import { CustomerDuplicateSearchService } from "./customer-duplicate-search.service";
import { customerDuplicateSearchPreferenceInput } from "./customer-duplicate-search-preferences.contracts";
import { CustomerDuplicateSearchPreferencesService } from "./customer-duplicate-search-preferences.service";
import { customerExportInput } from "./customer-export.contracts";
import { CustomerExportService } from "./customer-export.service";
import {
	CustomerFollowingMembersService,
	customerFollowingExitInput,
	customerFollowingShareInput,
	customerFollowingTargetsInput,
} from "./customer-following-members.service";
import { CustomerFollowsService } from "./customer-follows.service";
import { CustomerHistoryService } from "./customer-history.service";
import {
	customerListPreferenceInput,
	customerListPreferenceViewInput,
} from "./customer-list-preferences.contracts";
import { CustomerListPreferencesService } from "./customer-list-preferences.service";
import { CustomerMonitorService } from "./customer-monitor.service";
import {
	customerPoolClaimInput,
	customerPoolReleaseInput,
	customerPoolTimelineInput,
} from "./customer-pool.contracts";
import { CustomerPoolTransitionsService } from "./customer-pool-transitions.service";
import {
	customerProductTrendsInput,
	customerSalesAnalyticsInput,
} from "./customer-sales-analytics.contracts";
import { CustomerSalesAnalyticsService } from "./customer-sales-analytics.service";
import {
	CustomerScheduleEditorPreferencesService,
	customerScheduleEditorPreferenceInput,
} from "./customer-schedule-editor-preferences.service";
import {
	customerScheduleDesktopAcknowledgeInput,
	customerScheduleDesktopInput,
	customerScheduleNoticeReadInput,
	customerScheduleNoticesInput,
	customerScheduleNotificationPreferenceInput,
} from "./customer-schedule-notices.contracts";
import { CustomerScheduleNoticesService } from "./customer-schedule-notices.service";
import {
	customerScheduleCancelInput,
	customerScheduleCompleteInput,
	customerScheduleCreateInput,
	customerScheduleDetailInput,
	customerScheduleHistoryInput,
	customerScheduleOccurrencesInput,
	customerScheduleParticipantsInput,
	customerSchedulesInput,
	customerScheduleUpdateInput,
} from "./customer-schedules.contracts";
import { CustomerSchedulesService } from "./customer-schedules.service";
import {
	customerSegmentDeleteInput,
	customerSegmentSaveInput,
} from "./customer-segments.contracts";
import { CustomerSegmentsService } from "./customer-segments.service";

@Router({ alias: "companies" })
@UseMiddlewares(AuthMiddleware)
export class CompaniesRouter {
	@Query({ input: customerAnalysisInput })
	customerAnalysis(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerAnalysisInput>,
	) {
		return this.analysis.read(ctx.user.id, input);
	}

	@Mutation({ input: customerAnalysisInput })
	generateCustomerAnalysis(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerAnalysisInput>,
	) {
		return this.analysis.generate(ctx.user.id, input);
	}
	@Query({ input: customerListPreferenceViewInput })
	listPreference(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerListPreferenceViewInput>,
	) {
		return this.listPreferences.preference(ctx.user.id, input);
	}
	@Mutation({ input: customerListPreferenceInput })
	saveListPreference(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerListPreferenceInput>,
	) {
		return this.listPreferences.save(ctx.user.id, input);
	}
	@Query()
	duplicateSearchPreferences(@Ctx() ctx: AuthedTrpcContext) {
		return this.duplicateSearchPreferencesService.preferences(ctx.user.id);
	}
	@Mutation({ input: customerDuplicateSearchPreferenceInput })
	saveDuplicateSearchPreferences(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerDuplicateSearchPreferenceInput>,
	) {
		return this.duplicateSearchPreferencesService.save(ctx.user.id, input);
	}
	@Query()
	async mainProductCatalog(@Ctx() ctx: AuthedTrpcContext) {
		return this.companies.mainProductCatalog(ctx.user.id);
	}
	@Mutation({ input: customerScheduleDesktopAcknowledgeInput })
	async acknowledgeScheduleDesktop(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleDesktopAcknowledgeInput>,
	) {
		return this.scheduleNotices.acknowledgeDesktop(ctx.user.id, input);
	}
	@Query()
	async scheduleEditorPreferences(@Ctx() ctx: AuthedTrpcContext) {
		return this.scheduleEditorPreferencesService.preferences(ctx.user.id);
	}
	@Mutation({ input: customerScheduleEditorPreferenceInput })
	async saveScheduleEditorPreferences(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleEditorPreferenceInput>,
	) {
		return this.scheduleEditorPreferencesService.save(ctx.user.id, input);
	}
	@Query({ input: customerScheduleDesktopInput })
	async scheduleDesktopNotifications(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof customerScheduleDesktopInput>,
	) {
		return this.scheduleNotices.desktop(ctx.user.id, input);
	}
	@Query()
	async scheduleNotificationPreferences(@Ctx() ctx: AuthedTrpcContext) {
		return this.scheduleNotices.preferences(ctx.user.id);
	}
	@Mutation({ input: customerScheduleNotificationPreferenceInput })
	async saveScheduleNotificationPreferences(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleNotificationPreferenceInput>,
	) {
		return this.scheduleNotices.savePreferences(ctx.user.id, input);
	}
	constructor(
		@Inject(CustomerAnalysisService)
		private readonly analysis: CustomerAnalysisService,
		@Inject(CustomerDuplicateSearchPreferencesService)
		private readonly duplicateSearchPreferencesService: CustomerDuplicateSearchPreferencesService,
		@Inject(CustomerListPreferencesService)
		private readonly listPreferences: CustomerListPreferencesService,
		@Inject(CustomerDuplicateSearchService)
		private readonly duplicateSearchService: CustomerDuplicateSearchService,
		@Inject(CustomerScheduleEditorPreferencesService)
		private readonly scheduleEditorPreferencesService: CustomerScheduleEditorPreferencesService,
		@Inject(CustomerScheduleNoticesService)
		private readonly scheduleNotices: CustomerScheduleNoticesService,
		@Inject(CustomerSchedulesService)
		private readonly schedulesService: CustomerSchedulesService,
		@Inject(CompaniesService) private readonly companies: CompaniesService,
		@Inject(CustomerFollowsService)
		private readonly follows: CustomerFollowsService,
		@Inject(CustomerFollowingMembersService)
		private readonly followingMembers: CustomerFollowingMembersService,
		@Inject(CustomerSegmentsService)
		private readonly segmentsService: CustomerSegmentsService,
		@Inject(CustomerMonitorService)
		private readonly monitors: CustomerMonitorService,
		@Inject(CustomerExportService)
		private readonly exportsService: CustomerExportService,
		@Inject(CustomerBulkFieldsService)
		private readonly bulkFields: CustomerBulkFieldsService,
		@Inject(CustomerBulkFollowUpService)
		private readonly bulkFollowUps: CustomerBulkFollowUpService,
		@Inject(CustomerPoolTransitionsService)
		private readonly poolTransitions: CustomerPoolTransitionsService,
		@Inject(CustomerDocumentsService)
		private readonly documents: CustomerDocumentsService,
		@Inject(CustomerHistoryService)
		private readonly history: CustomerHistoryService,
		@Inject(CustomerSalesAnalyticsService)
		private readonly analytics: CustomerSalesAnalyticsService,
		@Inject(CustomerCommunicationAnalyticsService)
		private readonly communication: CustomerCommunicationAnalyticsService,
	) {}
	@Query({ input: customerScheduleNoticesInput })
	myScheduleReminders(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleNoticesInput>,
	) {
		return this.scheduleNotices.list(ctx.user.id, input);
	}
	@Mutation({ input: customerScheduleNoticeReadInput })
	markScheduleReminderRead(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleNoticeReadInput>,
	) {
		return this.scheduleNotices.markRead(ctx.user.id, input);
	}
	@Mutation({ input: customerScheduleUpdateInput })
	updateSchedule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleUpdateInput>,
	) {
		return this.schedulesService.update(ctx.user.id, input);
	}
	@Query({ input: customerScheduleHistoryInput })
	scheduleHistory(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleHistoryInput>,
	) {
		return this.schedulesService.history(ctx.user.id, input);
	}
	@Mutation({ input: customerScheduleCompleteInput })
	completeSchedule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleCompleteInput>,
	) {
		return this.schedulesService.complete(ctx.user.id, input);
	}
	@Mutation({ input: customerScheduleCancelInput })
	cancelSchedule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleCancelInput>,
	) {
		return this.schedulesService.cancel(ctx.user.id, input);
	}
	@Query({ input: customerScheduleOccurrencesInput })
	scheduleOccurrences(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleOccurrencesInput>,
	) {
		return this.schedulesService.occurrences(ctx.user.id, input);
	}
	@Query({ input: customerScheduleDetailInput })
	scheduleDetail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleDetailInput>,
	) {
		return this.schedulesService.detail(ctx.user.id, input);
	}
	@Query({ input: customerScheduleParticipantsInput })
	scheduleParticipantOptions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleParticipantsInput>,
	) {
		return this.schedulesService.participantOptions(ctx.user.id, input);
	}
	@Mutation({ input: customerScheduleCreateInput })
	createSchedule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerScheduleCreateInput>,
	) {
		return this.schedulesService.create(ctx.user.id, input);
	}
	@Query({ input: customerSchedulesInput })
	schedules(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerSchedulesInput>,
	) {
		return this.schedulesService.list(ctx.user.id, input);
	}
	@Query({ input: customerProductTrendsInput })
	productTrends(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerProductTrendsInput>,
	) {
		return this.analytics.productTrends(ctx.user.id, input);
	}
	@Query({ input: customerCommunicationReportInput })
	communicationReport(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerCommunicationReportInput>,
	) {
		return this.communication.communication(ctx.user.id, input);
	}
	@Query({ input: customerCommunicationAnalyticsInput })
	communicationAnalytics(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerCommunicationAnalyticsInput>,
	) {
		return this.communication.communication(ctx.user.id, input);
	}

	@Query({ input: customerSalesAnalyticsInput })
	salesAnalytics(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerSalesAnalyticsInput>,
	) {
		return this.analytics.sales(ctx.user.id, input);
	}

	@Query({ input: customerPoolTimelineInput })
	operationHistory(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolTimelineInput>,
	) {
		return this.history.timeline(ctx.user.id, input);
	}

	@Query({ input: customerDocumentListInput })
	documentList(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerDocumentListInput>,
	) {
		return this.documents.list(ctx.user.id, input);
	}

	@Mutation({ input: customerDocumentMoveInput })
	documentMove(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerDocumentMoveInput>,
	) {
		return this.documents.move(ctx.user.id, input);
	}

	@Query({ input: customerDocumentSelectionInput })
	documentSelection(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerDocumentSelectionInput>,
	) {
		return this.documents.selection(ctx.user.id, input);
	}

	@Query({ input: companyIdInput })
	poolClaimConfiguration(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("id") id: string,
	) {
		return this.poolTransitions.claimConfiguration(ctx.user.id, id);
	}

	@Mutation({ input: customerPoolClaimInput })
	claimFromPool(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolClaimInput>,
	) {
		return this.poolTransitions.claim(ctx.user.id, input);
	}

	@Query({ input: companyIdInput })
	poolReleaseOptions(@Ctx() ctx: AuthedTrpcContext, @Input("id") id: string) {
		return this.poolTransitions.releaseOptions(ctx.user.id, id);
	}

	@Mutation({ input: customerPoolReleaseInput })
	releaseToPool(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolReleaseInput>,
	) {
		return this.poolTransitions.release(ctx.user.id, input);
	}

	@Query({ input: customerBulkPoolGroupOptionsInput })
	bulkPoolGroupOptions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerBulkPoolGroupOptionsInput>,
	) {
		return this.bulkFields.poolGroupOptions(ctx.user.id, input);
	}

	@Mutation({ input: customerBulkFieldInput })
	applyBulkField(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerBulkFieldInput>,
	) {
		return this.bulkFields.apply(ctx.user.id, input);
	}

	@Query()
	followUpMentions(@Ctx() ctx: AuthedTrpcContext) {
		return this.bulkFollowUps.mentionRows(ctx.user.id);
	}
	@Mutation({ input: customerFollowUpMentionReadInput })
	markFollowUpMentionRead(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowUpMentionReadInput>,
	): Promise<{ count: number }> {
		return this.bulkFollowUps.markMentionRead(ctx.user.id, input.id);
	}
	@Query()
	followUpSnippets(@Ctx() ctx: AuthedTrpcContext) {
		return this.bulkFollowUps.snippets(ctx.user.id);
	}
	@Mutation({ input: customerFollowUpSnippetsInput })
	saveFollowUpSnippets(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowUpSnippetsInput>,
	) {
		return this.bulkFollowUps.saveSnippets(ctx.user.id, input);
	}

	@Mutation({ input: customerBulkFollowUpInput })
	bulkFollowUp(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerBulkFollowUpInput>,
	) {
		return this.bulkFollowUps.create(ctx.user.id, input);
	}

	@Mutation({ input: customerExportInput })
	exportSelected(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerExportInput>,
	) {
		return this.exportsService.selected(ctx.user.id, input);
	}

	@Query()
	segments(@Ctx() ctx: AuthedTrpcContext) {
		return this.segmentsService.list(ctx.user.id);
	}

	@Query({ input: z.object({ scope: z.enum(["all", "mine"]) }) })
	monitorStatus(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: { scope: "all" | "mine" },
	) {
		return this.monitors.status(ctx.user.id, input.scope);
	}

	@Mutation({
		input: z.object({
			id: z.string().min(1).max(100),
			companyId: z.string().min(1),
			fields: z.array(z.string()).min(1).max(9),
			values: z
				.record(z.string(), z.string().trim().min(1).max(2000))
				.optional(),
		}),
	})
	applyMonitorFields(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: {
			id: string;
			companyId: string;
			fields: string[];
			values?: Record<string, string>;
		},
	) {
		return this.companies.update(input.companyId, {}, ctx.user.id, {
			id: input.id,
			fields: input.fields,
			values: input.values,
		});
	}

	@Mutation({
		input: z.object({
			id: z.string().min(1).max(100),
			language: z.enum(["en", "zh"]),
		}),
	})
	generateMonitorMail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: { id: string; language: "en" | "zh" },
	) {
		return this.monitors.generateMail(ctx.user.id, input.id, input.language);
	}

	@Mutation()
	refreshMonitor(@Ctx() ctx: AuthedTrpcContext) {
		return this.monitors.refresh(ctx.user.id);
	}

	@Mutation({ input: z.object({ id: z.string().min(1).max(100) }) })
	ignoreMonitor(@Ctx() ctx: AuthedTrpcContext, @Input() input: { id: string }) {
		return this.monitors.ignore(ctx.user.id, input.id);
	}

	@Query({ input: z.object({ scope: z.enum(["all", "mine"]) }) })
	segmentCounts(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: { scope: "all" | "mine" },
	) {
		return this.segmentsService.counts(ctx.user.id, input.scope);
	}

	@Query({ input: z.object({ scope: z.enum(["all", "mine"]) }) })
	poolForecast(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: { scope: "all" | "mine" },
	) {
		return this.segmentsService.poolForecast(ctx.user.id, input.scope);
	}

	@Mutation({ input: customerSegmentSaveInput })
	saveSegment(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerSegmentSaveInput>,
	) {
		return this.segmentsService.save(ctx.user.id, input);
	}

	@Mutation({ input: customerSegmentDeleteInput })
	deleteSegment(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerSegmentDeleteInput>,
	) {
		return this.segmentsService.delete(ctx.user.id, input);
	}

	@Query({ input: companyListInput })
	selectionIds(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof companyListInput>,
	) {
		return this.companies.selectionIds(input, ctx.user.id);
	}

	@Query({ input: companyListInput })
	async list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof companyListInput>,
	) {
		return this.companies.list(input, ctx.user.id);
	}

	@Query({ input: companyIdInput })
	async byId(@Ctx() ctx: AuthedTrpcContext, @Input("id") id: string) {
		return this.companies.byId(id, ctx.user.id);
	}
	@Query({ input: companyIdInput })
	poolGroupOptions(@Ctx() ctx: AuthedTrpcContext, @Input("id") id: string) {
		return this.companies.poolGroupOptions(id, ctx.user.id);
	}

	@Query({ input: companyOptionsInput })
	async options(@Input("q") q: string) {
		return this.companies.options(q);
	}

	@Query({ input: companyLookupInput })
	async lookup(@Ctx() ctx: AuthedTrpcContext, @Input("ids") ids: string[]) {
		return this.companies.lookup(ids, ctx.user.id);
	}

	@Query({ input: companyIdInput })
	async followingMembersList(
		@Ctx() ctx: AuthedTrpcContext,
		@Input("id") id: string,
	) {
		return this.followingMembers.list(ctx.user.id, id);
	}

	@Mutation({ input: customerFollowingExitInput })
	async cancelFollowing(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowingExitInput>,
	) {
		return this.followingMembers.exit(ctx.user.id, input, "SELF");
	}

	@Mutation({ input: customerFollowingShareInput })
	async shareFollowingMember(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowingShareInput>,
	) {
		return this.followingMembers.share(ctx.user.id, input);
	}

	@Query({ input: customerFollowingTargetsInput })
	async followingShareTargets(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowingTargetsInput>,
	) {
		return this.followingMembers.shareTargets(ctx.user.id, input);
	}

	@Mutation({ input: customerFollowingExitInput })
	async removeFollowingMember(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowingExitInput>,
	) {
		return this.followingMembers.exit(ctx.user.id, input, "REMOVE");
	}

	@Mutation({ input: companyFollowInput })
	async setFollow(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof companyFollowInput>,
	) {
		return this.follows.set(ctx.user.id, input);
	}

	@Mutation({ input: companyBulkFollowInput })
	async setFollows(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof companyBulkFollowInput>,
	) {
		return this.follows.setMany(ctx.user.id, input);
	}

	@Mutation({ input: aiExtractInput })
	async aiExtract(@Ctx() ctx: AuthedTrpcContext, @Input("text") text: string) {
		return this.companies.aiExtract(text, ctx.user.id);
	}

	@Query()
	async customerNumberPreview(@Ctx() ctx: AuthedTrpcContext) {
		return this.companies.customerNumberPreview(ctx.user.id);
	}

	@Query({ input: companyCreationPoolGroupsInput })
	async creationPoolGroups(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof companyCreationPoolGroupsInput>,
	) {
		return this.companies.creationPoolGroups(ctx.user.id, input.ownerId);
	}

	@Mutation({ input: companyCreateInput })
	async create(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof companyCreateInput>,
	) {
		return this.companies.create(input, ctx.user.id);
	}

	@Mutation({ input: companyUpdateArgs })
	async update(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof companyUpdateArgs>,
	) {
		return this.companies.update(input.id, input.data, ctx.user.id);
	}

	@Query()
	async duplicates(@Ctx() ctx: AuthedTrpcContext) {
		return this.companies.duplicates(ctx.user.id);
	}

	@Query({ input: customerDuplicateSearchInput })
	async duplicateSearch(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof customerDuplicateSearchInput>,
	) {
		return this.duplicateSearchService.search(ctx.user.id, input);
	}

	@Query({ input: companyMergeInput.pick({ keepId: true, mergeId: true }) })
	async mergePreview(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: { keepId: string; mergeId: string },
	) {
		return this.companies.mergePreview(
			input.keepId,
			input.mergeId,
			ctx.user.id,
		);
	}

	@Query({ input: companyMergeBatchPreviewInput })
	async mergeBatchPreview(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof companyMergeBatchPreviewInput>,
	) {
		return this.companies.mergeBatchPreview(input, ctx.user.id);
	}

	@Mutation({ input: companyMergeBatchInput })
	async mergeBatch(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof companyMergeBatchInput>,
	) {
		return this.companies.mergeBatch(input, ctx.user.id);
	}

	@Mutation({ input: companyMergeInput })
	async merge(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof companyMergeInput>,
	) {
		return this.companies.merge(
			input.keepId,
			input.mergeId,
			ctx.user.id,
			input,
		);
	}

	@Mutation({ input: companyIdInput })
	async enrich(@Ctx() ctx: AuthedTrpcContext, @Input("id") id: string) {
		return this.companies.enrich(id, ctx.user.id);
	}

	@Mutation({ input: companyIdInput })
	async research(@Ctx() ctx: AuthedTrpcContext, @Input("id") id: string) {
		return this.companies.research(id, ctx.user.id);
	}

	@Mutation({ input: setPrimaryContactInput })
	async setPrimaryContact(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof setPrimaryContactInput>,
	) {
		return this.companies.setPrimaryContact(
			input.companyId,
			input.contactId,
			ctx.user.id,
		);
	}
}
