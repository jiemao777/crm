import { Module } from "@nestjs/common";
import { FeedbackRouter } from "./feedback.router";
import { FeedbackService } from "./feedback.service";
import { FeedbackAttachmentController } from "./feedback-attachment.controller";

@Module({
	controllers: [FeedbackAttachmentController],
	providers: [FeedbackService, FeedbackRouter],
	exports: [FeedbackService],
})
export class FeedbackModule {}
