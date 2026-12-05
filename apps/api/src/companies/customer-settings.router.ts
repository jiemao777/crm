import { Inject } from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import type { z } from "zod";
import {
	customerFollowTaskListInput,
	customerFollowTaskRuleDeleteInput,
	customerFollowTaskRuleListInput,
	customerFollowTaskRuleSaveInput,
} from "../../../../packages/db/src/customer-follow-task.contracts";
import { customerMailReplyTaskRuleSaveInput } from "../../../../packages/db/src/customer-mail-reply-task.contracts";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import { customerActivitySettingsSaveInput } from "./customer-activity-settings.contracts";
import { CustomerActivitySettingsService } from "./customer-activity-settings.service";
import {
	customerBusinessTypeDeleteInput,
	customerBusinessTypeListInput,
	customerBusinessTypeSaveInput,
} from "./customer-business-types.contracts";
import { CustomerBusinessTypesService } from "./customer-business-types.service";
import {
	customerCapacityLimitSaveInput,
	customerCapacityListInput,
	customerCapacitySettingsSaveInput,
} from "./customer-capacity.contracts";
import { CustomerCapacityService } from "./customer-capacity.service";
import { customerFollowRulesSaveInput } from "./customer-follow-rules.contracts";
import { CustomerFollowRulesService } from "./customer-follow-rules.service";
import { CustomerFollowTaskSettingsService } from "./customer-follow-task-settings.service";
import { CustomerFollowTasksService } from "./customer-follow-tasks.service";
import {
	customerGroupAssignInput,
	customerGroupDeleteInput,
	customerGroupMoveInput,
	customerGroupSaveInput,
} from "./customer-groups.contracts";
import { CustomerGroupsService } from "./customer-groups.service";
import {
	customerIntakeBlacklistCreateInput,
	customerIntakeBlacklistDeleteInput,
	customerIntakeBlacklistListInput,
} from "./customer-intake-blacklist.contracts";
import { CustomerIntakeBlacklistService } from "./customer-intake-blacklist.service";
import { CustomerMailReplyTaskSettingsService } from "./customer-mail-reply-task-settings.service";
import { CustomerMailReplyTasksService } from "./customer-mail-reply-tasks.service";
import {
	customerPoolClaimLimitSaveInput,
	customerPoolConfigListInput,
	customerPoolReasonSaveInput,
	customerPoolSettingsSaveInput,
	customerPoolVersionedId,
	customerPoolWhitelistInput,
} from "./customer-pool.contracts";
import {
	customerPoolRuleSaveInput,
	customerPoolRuleToggleInput,
} from "./customer-pool-rules.contracts";
import { CustomerPoolSettingsService } from "./customer-pool-settings.service";
import {
	customerSourceDeleteInput,
	customerSourceListInput,
	customerSourceOptionsInput,
	customerSourceOrderInput,
	customerSourceSaveInput,
} from "./customer-sources.contracts";
import { CustomerSourcesService } from "./customer-sources.service";
import {
	customerStageDeleteInput,
	customerStageListInput,
	customerStageSaveInput,
} from "./customer-stages.contracts";
import { CustomerStagesService } from "./customer-stages.service";
import {
	customerCompanyTagSaveInput,
	customerPrivateTagSaveInput,
	customerTagAssignInput,
	customerTagBulkInput,
	customerTagDeleteInput,
	customerTagListInput,
} from "./customer-tags.contracts";
import { CustomerTagsService } from "./customer-tags.service";

@Router({ alias: "customerSettings" })
@UseMiddlewares(AuthMiddleware)
export class CustomerSettingsRouter {
	constructor(
		@Inject(CustomerPoolSettingsService)
		private readonly poolService: CustomerPoolSettingsService,
		@Inject(CustomerStagesService)
		private readonly stagesService: CustomerStagesService,
		@Inject(CustomerBusinessTypesService)
		private readonly businessTypesService: CustomerBusinessTypesService,
		@Inject(CustomerGroupsService)
		private readonly groupsService: CustomerGroupsService,
		@Inject(CustomerTagsService)
		private readonly tagsService: CustomerTagsService,
		@Inject(CustomerSourcesService)
		private readonly sourcesService: CustomerSourcesService,
		@Inject(CustomerIntakeBlacklistService)
		private readonly intakeBlacklist: CustomerIntakeBlacklistService,
		@Inject(CustomerFollowRulesService)
		private readonly followRules: CustomerFollowRulesService,
		@Inject(CustomerActivitySettingsService)
		private readonly activitySettingsService: CustomerActivitySettingsService,
		@Inject(CustomerFollowTaskSettingsService)
		private readonly followTasks: CustomerFollowTaskSettingsService,
		@Inject(CustomerFollowTasksService)
		private readonly tasks: CustomerFollowTasksService,
		@Inject(CustomerMailReplyTaskSettingsService)
		private readonly mailReplyTasks: CustomerMailReplyTaskSettingsService,
		@Inject(CustomerMailReplyTasksService)
		private readonly mailReplyTaskList: CustomerMailReplyTasksService,
		@Inject(CustomerCapacityService)
		private readonly capacity: CustomerCapacityService,
	) {}

	@Query()
	myMailReplyTaskReminders(@Ctx() ctx: AuthedTrpcContext) {
		return this.mailReplyTaskList.reminders(ctx.user.id, new Date());
	}

	@Query({ input: customerFollowTaskListInput })
	myMailReplyTasks(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowTaskListInput>,
	) {
		return this.mailReplyTaskList.list(ctx.user.id, input);
	}

	@Query({ input: customerFollowTaskRuleListInput })
	taskRules(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowTaskRuleListInput>,
	) {
		return this.followTasks.listAll(ctx.user.id, input);
	}

	@Query()
	mailReplyTaskRuleOptions(@Ctx() ctx: AuthedTrpcContext) {
		return this.mailReplyTasks.options(ctx.user.id);
	}

	@Query({ input: customerFollowTaskRuleListInput })
	mailReplyTaskRules(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowTaskRuleListInput>,
	) {
		return this.mailReplyTasks.list(ctx.user.id, input);
	}

	@Mutation({ input: customerMailReplyTaskRuleSaveInput })
	saveMailReplyTaskRule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerMailReplyTaskRuleSaveInput>,
	) {
		return this.mailReplyTasks.save(ctx.user.id, input);
	}

	@Mutation({ input: customerFollowTaskRuleDeleteInput })
	deleteMailReplyTaskRule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowTaskRuleDeleteInput>,
	) {
		return this.mailReplyTasks.delete(ctx.user.id, input);
	}

	@Query()
	capacitySettings(@Ctx() ctx: AuthedTrpcContext) {
		return this.capacity.settings(ctx.user.id);
	}

	@Mutation({ input: customerCapacitySettingsSaveInput })
	saveCapacitySettings(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerCapacitySettingsSaveInput>,
	) {
		return this.capacity.saveSettings(ctx.user.id, input);
	}

	@Query({ input: customerCapacityListInput })
	capacityLimits(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerCapacityListInput>,
	) {
		return this.capacity.list(ctx.user.id, input);
	}

	@Mutation({ input: customerCapacityLimitSaveInput })
	saveCapacityLimits(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerCapacityLimitSaveInput>,
	) {
		return this.capacity.saveLimits(ctx.user.id, input);
	}

	@Query()
	followTaskRuleOptions(@Ctx() ctx: AuthedTrpcContext) {
		return this.followTasks.options(ctx.user.id);
	}

	@Query()
	myFollowTaskReminders(@Ctx() ctx: AuthedTrpcContext) {
		return this.tasks.reminders(ctx.user.id, new Date());
	}

	@Query({ input: customerFollowTaskListInput })
	myFollowTasks(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowTaskListInput>,
	) {
		return this.tasks.list(ctx.user.id, input);
	}

	@Query({ input: customerFollowTaskRuleListInput })
	followTaskRules(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowTaskRuleListInput>,
	) {
		return this.followTasks.list(ctx.user.id, input);
	}

	@Mutation({ input: customerFollowTaskRuleSaveInput })
	saveFollowTaskRule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowTaskRuleSaveInput>,
	) {
		return this.followTasks.save(ctx.user.id, input);
	}

	@Mutation({ input: customerFollowTaskRuleDeleteInput })
	deleteFollowTaskRule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowTaskRuleDeleteInput>,
	) {
		return this.followTasks.delete(ctx.user.id, input);
	}

	@Query()
	followRuleSettings(@Ctx() ctx: AuthedTrpcContext) {
		return this.followRules.read(ctx.user.id);
	}

	@Mutation({ input: customerFollowRulesSaveInput })
	saveFollowRuleSettings(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerFollowRulesSaveInput>,
	) {
		return this.followRules.save(ctx.user.id, input);
	}

	@Query()
	activitySettings(@Ctx() ctx: AuthedTrpcContext) {
		return this.activitySettingsService.read(ctx.user.id);
	}

	@Mutation({ input: customerActivitySettingsSaveInput })
	saveActivitySettings(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerActivitySettingsSaveInput>,
	) {
		return this.activitySettingsService.save(ctx.user.id, input);
	}

	@Query({ input: customerIntakeBlacklistListInput })
	intakeBlacklistRules(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerIntakeBlacklistListInput>,
	) {
		return this.intakeBlacklist.list(ctx.user.id, input);
	}
	@Mutation({ input: customerIntakeBlacklistCreateInput })
	createIntakeBlacklistRule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerIntakeBlacklistCreateInput>,
	) {
		return this.intakeBlacklist.create(ctx.user.id, input);
	}
	@Mutation({ input: customerIntakeBlacklistDeleteInput })
	deleteIntakeBlacklistRule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerIntakeBlacklistDeleteInput>,
	) {
		return this.intakeBlacklist.delete(ctx.user.id, input);
	}

	@Query({ input: customerPoolConfigListInput })
	poolRules(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolConfigListInput>,
	) {
		return this.poolService.rules(ctx.user.id, input);
	}

	@Mutation({ input: customerPoolRuleSaveInput })
	savePoolRule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolRuleSaveInput>,
	) {
		return this.poolService.saveRule(ctx.user.id, input);
	}

	@Mutation({ input: customerPoolRuleToggleInput })
	togglePoolRule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolRuleToggleInput>,
	) {
		return this.poolService.toggleRule(ctx.user.id, input);
	}

	@Mutation({ input: customerPoolVersionedId })
	deletePoolRule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolVersionedId>,
	) {
		return this.poolService.deleteRule(ctx.user.id, input);
	}

	@Query({ input: customerPoolConfigListInput })
	poolMembers(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolConfigListInput>,
	) {
		return this.poolService.memberOptions(ctx.user.id, input);
	}

	@Query()
	poolSettings(@Ctx() ctx: AuthedTrpcContext) {
		return this.poolService.settings(ctx.user.id);
	}

	@Mutation({ input: customerPoolSettingsSaveInput })
	savePoolSettings(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolSettingsSaveInput>,
	) {
		return this.poolService.saveSettings(ctx.user.id, input);
	}

	@Query({ input: customerPoolConfigListInput })
	poolReasons(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolConfigListInput>,
	) {
		return this.poolService.reasons(ctx.user.id, input);
	}

	@Mutation({ input: customerPoolReasonSaveInput })
	savePoolReason(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolReasonSaveInput>,
	) {
		return this.poolService.saveReason(ctx.user.id, input);
	}

	@Mutation({ input: customerPoolVersionedId })
	deletePoolReason(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolVersionedId>,
	) {
		return this.poolService.deleteReason(ctx.user.id, input);
	}

	@Query({ input: customerPoolConfigListInput })
	poolClaimLimits(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolConfigListInput>,
	) {
		return this.poolService.claimLimits(ctx.user.id, input);
	}

	@Mutation({ input: customerPoolClaimLimitSaveInput })
	savePoolClaimLimit(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolClaimLimitSaveInput>,
	) {
		return this.poolService.saveClaimLimit(ctx.user.id, input);
	}

	@Mutation({ input: customerPoolVersionedId })
	deletePoolClaimLimit(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolVersionedId>,
	) {
		return this.poolService.deleteClaimLimit(ctx.user.id, input);
	}

	@Query({ input: customerPoolConfigListInput })
	poolWhitelist(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolConfigListInput>,
	) {
		return this.poolService.whitelist(ctx.user.id, input);
	}

	@Mutation({ input: customerPoolWhitelistInput })
	changePoolWhitelist(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPoolWhitelistInput>,
	) {
		return this.poolService.changeWhitelist(ctx.user.id, input);
	}

	@Query({ input: customerStageListInput })
	stages(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerStageListInput>,
	) {
		return this.stagesService.list(ctx.user.id, input);
	}

	@Query()
	stageOptions(@Ctx() ctx: AuthedTrpcContext) {
		return this.stagesService.options(ctx.user.id);
	}

	@Mutation({ input: customerStageSaveInput })
	saveStage(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerStageSaveInput>,
	) {
		return this.stagesService.save(ctx.user.id, input);
	}

	@Mutation({ input: customerStageDeleteInput })
	deleteStage(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerStageDeleteInput>,
	) {
		return this.stagesService.delete(ctx.user.id, input);
	}

	@Query({ input: customerBusinessTypeListInput })
	businessTypes(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerBusinessTypeListInput>,
	) {
		return this.businessTypesService.list(ctx.user.id, input);
	}

	@Query()
	businessTypeOptions(@Ctx() ctx: AuthedTrpcContext) {
		return this.businessTypesService.options(ctx.user.id);
	}

	@Mutation({ input: customerBusinessTypeSaveInput })
	saveBusinessType(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerBusinessTypeSaveInput>,
	) {
		return this.businessTypesService.save(ctx.user.id, input);
	}

	@Mutation({ input: customerBusinessTypeDeleteInput })
	deleteBusinessType(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerBusinessTypeDeleteInput>,
	) {
		return this.businessTypesService.delete(ctx.user.id, input);
	}

	@Query({ input: customerSourceListInput })
	sources(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerSourceListInput>,
	) {
		return this.sourcesService.list(ctx.user.id, input);
	}

	@Query({ input: customerSourceOptionsInput })
	sourceOptions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerSourceOptionsInput>,
	) {
		return this.sourcesService.options(ctx.user.id, input);
	}

	@Query()
	sourceTree(@Ctx() ctx: AuthedTrpcContext) {
		return this.sourcesService.tree(ctx.user.id);
	}

	@Mutation()
	addOkkiSources(@Ctx() ctx: AuthedTrpcContext) {
		return this.sourcesService.addOkkiSources(ctx.user.id);
	}

	@Mutation({ input: customerSourceOrderInput })
	reorderSources(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerSourceOrderInput>,
	) {
		return this.sourcesService.reorder(ctx.user.id, input);
	}

	@Mutation({ input: customerSourceSaveInput })
	saveSource(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerSourceSaveInput>,
	) {
		return this.sourcesService.save(ctx.user.id, input);
	}

	@Mutation({ input: customerSourceDeleteInput })
	deleteSource(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerSourceDeleteInput>,
	) {
		return this.sourcesService.delete(ctx.user.id, input);
	}

	@Query()
	groups(@Ctx() ctx: AuthedTrpcContext) {
		return this.groupsService.list(ctx.user.id);
	}

	@Query({ input: customerTagListInput })
	tags(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerTagListInput>,
	) {
		return this.tagsService.list(ctx.user.id, input);
	}

	@Mutation({ input: customerTagAssignInput })
	assignTags(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerTagAssignInput>,
	) {
		return this.tagsService.assign(ctx.user.id, input);
	}

	@Mutation({ input: customerTagBulkInput })
	applyBulkTags(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerTagBulkInput>,
	) {
		return this.tagsService.applyBulk(ctx.user.id, input);
	}

	@Query()
	tagOptions(@Ctx() ctx: AuthedTrpcContext) {
		return this.tagsService.options(ctx.user.id);
	}

	@Mutation({ input: customerCompanyTagSaveInput })
	saveCompanyTag(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerCompanyTagSaveInput>,
	) {
		return this.tagsService.save(ctx.user.id, input);
	}

	@Mutation({ input: customerPrivateTagSaveInput })
	savePrivateTag(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerPrivateTagSaveInput>,
	) {
		return this.tagsService.save(ctx.user.id, input);
	}

	@Mutation({ input: customerTagDeleteInput })
	deleteCompanyTag(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerTagDeleteInput>,
	) {
		return this.tagsService.delete(ctx.user.id, "COMPANY", input);
	}

	@Mutation({ input: customerTagDeleteInput })
	deletePrivateTag(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerTagDeleteInput>,
	) {
		return this.tagsService.delete(ctx.user.id, "PRIVATE", input);
	}

	@Query()
	groupOptions(@Ctx() ctx: AuthedTrpcContext) {
		return this.groupsService.list(ctx.user.id, true);
	}

	@Mutation({ input: customerGroupSaveInput })
	saveGroup(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerGroupSaveInput>,
	) {
		return this.groupsService.save(ctx.user.id, input);
	}

	@Mutation({ input: customerGroupDeleteInput })
	deleteGroup(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerGroupDeleteInput>,
	) {
		return this.groupsService.delete(ctx.user.id, input);
	}

	@Mutation({ input: customerGroupMoveInput })
	moveGroups(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerGroupMoveInput>,
	) {
		return this.groupsService.move(ctx.user.id, input);
	}

	@Mutation({ input: customerGroupAssignInput })
	assignGroups(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerGroupAssignInput>,
	) {
		return this.groupsService.assign(ctx.user.id, input);
	}
}
