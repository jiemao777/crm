import { Module } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module";
import { MailOwnerTransferService } from "../mail/mail-owner-transfer.service";
import { TrpcModule } from "../trpc/trpc.module";
import { CompaniesRouter } from "./companies.router";
import { CompaniesService } from "./companies.service";
import { CompanyDirectoryService } from "./company-directory.service";
import { CustomerActivitySettingsService } from "./customer-activity-settings.service";
import { CustomerAnalysisService } from "./customer-analysis.service";
import { CustomerBulkFieldsService } from "./customer-bulk-fields.service";
import { CustomerBulkFollowUpService } from "./customer-bulk-follow-up.service";
import { CustomerBusinessTypesService } from "./customer-business-types.service";
import { CustomerCapacityService } from "./customer-capacity.service";
import { CustomerCommunicationAnalyticsService } from "./customer-communication-analytics.service";
import { CustomerDocumentController } from "./customer-document.controller";
import { CustomerDocumentMailArchiveController } from "./customer-document-mail-archive.controller";
import { CustomerDocumentMailArchiveService } from "./customer-document-mail-archive.service";
import { CustomerDocumentRecoveryService } from "./customer-document-recovery.service";
import { CustomerDocumentUploadController } from "./customer-document-upload.controller";
import { CustomerDocumentUploadService } from "./customer-document-upload.service";
import { CustomerDocumentsService } from "./customer-documents.service";
import { CustomerDuplicateSearchService } from "./customer-duplicate-search.service";
import { CustomerDuplicateSearchPreferencesService } from "./customer-duplicate-search-preferences.service";
import { CustomerDuplicateSettingsRouter } from "./customer-duplicate-settings.router";
import { CustomerDuplicateSettingsService } from "./customer-duplicate-settings.service";
import { CustomerExportService } from "./customer-export.service";
import { CustomerExportArtifactService } from "./customer-export-artifact.service";
import { CustomerExportDownloadController } from "./customer-export-download.controller";
import { CustomerExportJobsRouter } from "./customer-export-jobs.router";
import { CustomerExportJobsService } from "./customer-export-jobs.service";
import { CustomerExportLeaseService } from "./customer-export-lease.service";
import { CustomerExportQueueService } from "./customer-export-queue.service";
import { CustomerExportRunnerService } from "./customer-export-runner.service";
import { CustomerFieldsRouter } from "./customer-fields.router";
import { CustomerFieldsService } from "./customer-fields.service";
import { CustomerFollowRulesService } from "./customer-follow-rules.service";
import { CustomerFollowTaskBatchService } from "./customer-follow-task-batch.service";
import { CustomerFollowTaskGenerationService } from "./customer-follow-task-generation.service";
import { CustomerFollowTaskReconcileService } from "./customer-follow-task-reconcile.service";
import { CustomerFollowTaskRunnerService } from "./customer-follow-task-runner.service";
import { CustomerFollowTaskSettingsService } from "./customer-follow-task-settings.service";
import { CustomerFollowTasksService } from "./customer-follow-tasks.service";
import { CustomerFollowingMembersService } from "./customer-following-members.service";
import { CustomerFollowsService } from "./customer-follows.service";
import { CustomerGroupsService } from "./customer-groups.service";
import { CustomerHistoryService } from "./customer-history.service";
import { CustomerImportRouter } from "./customer-import.router";
import { CustomerImportService } from "./customer-import.service";
import { CustomerImportRunnerService } from "./customer-import-runner.service";
import { CustomerImportWriterService } from "./customer-import-writer.service";
import { CustomerIntakeBlacklistService } from "./customer-intake-blacklist.service";
import { CustomerListPreferencesService } from "./customer-list-preferences.service";
import { CustomerMailReplyTaskCompletionService } from "./customer-mail-reply-task-completion.service";
import { CustomerMailReplyTaskEventsService } from "./customer-mail-reply-task-events.service";
import { CustomerMailReplyTaskGenerationService } from "./customer-mail-reply-task-generation.service";
import { CustomerMailReplyTaskReconcileService } from "./customer-mail-reply-task-reconcile.service";
import { CustomerMailReplyTaskRunnerService } from "./customer-mail-reply-task-runner.service";
import { CustomerMailReplyTaskSettingsService } from "./customer-mail-reply-task-settings.service";
import { CustomerMailReplyTasksService } from "./customer-mail-reply-tasks.service";
import { CustomerMailTrailRouter } from "./customer-mail-trail.router";
import { CustomerMailTrailService } from "./customer-mail-trail.service";
import { CustomerMatchingRouter } from "./customer-matching.router";
import { CustomerMatchingService } from "./customer-matching.service";
import { CustomerMonitorService } from "./customer-monitor.service";
import { CustomerOwnerTargetsService } from "./customer-owner-targets.service";
import { CustomerOwnerTransferService } from "./customer-owner-transfer.service";
import { CustomerOwnershipRouter } from "./customer-ownership.router";
import { CustomerPoolRouter } from "./customer-pool.router";
import { CustomerPoolNotificationRunnerService } from "./customer-pool-notification-runner.service";
import { CustomerPoolOrganizationsRouter } from "./customer-pool-organizations.router";
import { CustomerPoolOrganizationsService } from "./customer-pool-organizations.service";
import { CustomerPoolRuleRunnerService } from "./customer-pool-rule-runner.service";
import { CustomerPoolSettingsService } from "./customer-pool-settings.service";
import { CustomerPoolTransitionsService } from "./customer-pool-transitions.service";
import { CustomerRecycleRouter } from "./customer-recycle.router";
import { CustomerRecycleService } from "./customer-recycle.service";
import { CustomerResourceSharingRouter } from "./customer-resource-sharing.router";
import { CustomerResourceSharingService } from "./customer-resource-sharing.service";
import { CustomerSalesAnalyticsService } from "./customer-sales-analytics.service";
import { CustomerScheduleEditorPreferencesService } from "./customer-schedule-editor-preferences.service";
import { CustomerScheduleNoticesService } from "./customer-schedule-notices.service";
import { CustomerScheduleReminderGenerationService } from "./customer-schedule-reminder-generation.service";
import { CustomerScheduleReminderRunnerService } from "./customer-schedule-reminder-runner.service";
import { CustomerSchedulesService } from "./customer-schedules.service";
import { CustomerSegmentsService } from "./customer-segments.service";
import { CustomerSettingsRouter } from "./customer-settings.router";
import { CustomerSourcesService } from "./customer-sources.service";
import { CustomerStagesService } from "./customer-stages.service";
import { CustomerTagsService } from "./customer-tags.service";
import { FaviconService } from "./favicon.service";

@Module({
	imports: [TrpcModule, AgentModule],
	controllers: [
		CustomerDocumentController,
		CustomerDocumentMailArchiveController,
		CustomerDocumentUploadController,
		CustomerExportDownloadController,
	],
	providers: [
		CustomerMailTrailService,
		CustomerMailTrailRouter,
		CustomerPoolOrganizationsRouter,
		CustomerPoolOrganizationsService,
		CustomerDuplicateSearchPreferencesService,
		CustomerListPreferencesService,
		CustomerDuplicateSearchService,
		CustomerDuplicateSettingsRouter,
		CustomerDuplicateSettingsService,
		CustomerMatchingRouter,
		CustomerMatchingService,
		CompaniesService,
		CustomerRecycleService,
		CustomerRecycleRouter,
		CustomerSchedulesService,
		CustomerScheduleNoticesService,
		CustomerScheduleEditorPreferencesService,
		CustomerScheduleReminderGenerationService,
		CustomerScheduleReminderRunnerService,
		CustomerIntakeBlacklistService,
		CustomerActivitySettingsService,
		CustomerFollowRulesService,
		CustomerFollowTaskSettingsService,
		CustomerFollowTasksService,
		CustomerFollowTaskReconcileService,
		CustomerFollowTaskGenerationService,
		CustomerFollowTaskBatchService,
		CustomerFollowTaskRunnerService,
		CustomerMailReplyTaskSettingsService,
		CustomerMailReplyTasksService,
		CustomerMailReplyTaskGenerationService,
		CustomerMailReplyTaskEventsService,
		CustomerMailReplyTaskCompletionService,
		CustomerMailReplyTaskReconcileService,
		CustomerMailReplyTaskRunnerService,
		CustomerBulkFieldsService,
		CustomerBulkFollowUpService,
		CustomerBusinessTypesService,
		CustomerStagesService,
		CustomerPoolSettingsService,
		CustomerPoolTransitionsService,
		CustomerPoolRuleRunnerService,
		CustomerPoolNotificationRunnerService,
		CustomerPoolRouter,
		CompanyDirectoryService,
		CompaniesRouter,
		FaviconService,
		CustomerGroupsService,
		CustomerCapacityService,
		CustomerResourceSharingService,
		CustomerResourceSharingRouter,
		CustomerOwnershipRouter,
		CustomerOwnerTargetsService,
		CustomerOwnerTransferService,
		MailOwnerTransferService,
		CustomerHistoryService,
		CustomerSalesAnalyticsService,
		CustomerAnalysisService,
		CustomerCommunicationAnalyticsService,
		CustomerFollowsService,
		CustomerFollowingMembersService,
		CustomerExportService,
		CustomerExportJobsRouter,
		CustomerExportJobsService,
		CustomerExportLeaseService,
		CustomerExportArtifactService,
		CustomerExportRunnerService,
		CustomerExportQueueService,
		CustomerDocumentsService,
		CustomerDocumentRecoveryService,
		CustomerDocumentUploadService,
		CustomerDocumentMailArchiveService,
		CustomerSegmentsService,
		CustomerMonitorService,
		CustomerFieldsService,
		CustomerFieldsRouter,
		CustomerSettingsRouter,
		CustomerTagsService,
		CustomerSourcesService,
		CustomerImportRouter,
		CustomerImportService,
		CustomerImportWriterService,
		CustomerImportRunnerService,
	],
	exports: [
		CompaniesService,
		CustomerDuplicateSettingsService,
		CompanyDirectoryService,
		FaviconService,
		CustomerSchedulesService,
	],
})
export class CompaniesModule {}
