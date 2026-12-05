import { Module } from "@nestjs/common";
import { AgentProviderVerificationService } from "./agent-provider-verification.service";
import { AgentQueueService } from "./agent-queue.service";
import { AgentTriggerService } from "./agent-trigger.service";
import { AiExtractService } from "./ai-extract.service";
import { MailAssistService } from "./mail-assist.service";
import { MailSalesAnalysisService } from "./mail-sales-analysis.service";
import { MailSummaryService } from "./mail-summary.service";
import { ResearchProviderVerificationService } from "./research-provider-verification.service";

@Module({
	providers: [
		MailSummaryService,
		MailSalesAnalysisService,
		MailAssistService,
		AgentProviderVerificationService,
		AgentTriggerService,
		AgentQueueService,
		ResearchProviderVerificationService,
		AiExtractService,
	],
	exports: [
		MailSummaryService,
		MailSalesAnalysisService,
		MailAssistService,
		AgentProviderVerificationService,
		AgentTriggerService,
		AgentQueueService,
		ResearchProviderVerificationService,
		AiExtractService,
	],
})
export class AgentModule {}
