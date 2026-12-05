import { Global, Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { AccessRouter } from "./access.router";
import { AccessService } from "./access.service";
import { AccessAccountsService } from "./access-accounts.service";
import { AccessQueryRouter } from "./access-query.router";
import { AccessQueryService } from "./access-query.service";
import { ApproverRestrictionsRouter } from "./approver-restrictions.router";
import { ApproverRestrictionsService } from "./approver-restrictions.service";
import { CustomerFieldAccessService } from "./customer-field-access.service";
import { WorkflowRulesRouter } from "./workflow-rules.router";
import { WorkflowRulesService } from "./workflow-rules.service";

@Global()
@Module({
	imports: [TrpcModule],
	providers: [
		AccessService,
		AccessAccountsService,
		CustomerFieldAccessService,
		AccessRouter,
		AccessQueryRouter,
		AccessQueryService,
		ApproverRestrictionsRouter,
		ApproverRestrictionsService,
		WorkflowRulesRouter,
		WorkflowRulesService,
	],
	exports: [AccessService, CustomerFieldAccessService],
})
export class AccessModule {}
