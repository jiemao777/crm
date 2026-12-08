import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { PDF_ENGINE, type PdfEngine } from "./pdf-engine.port";
import { PdfToolCleanupService } from "./pdf-tool-cleanup.service";
import { PdfToolFailure } from "./pdf-tool-storage";
import { PdfToolsController } from "./pdf-tools.controller";
import { PdfToolsRouter } from "./pdf-tools.router";
import { PdfToolsService } from "./pdf-tools.service";
const unavailable = async () => {
	throw new PdfToolFailure("PDF_EDITING_UNAVAILABLE");
};
@Module({
	imports: [TrpcModule],
	controllers: [PdfToolsController],
	providers: [
		PdfToolsService,
		PdfToolsRouter,
		PdfToolCleanupService,
		{
			provide: PDF_ENGINE,
			useValue: {
				inspectPdf: unavailable,
				applyPdfEdits: unavailable,
				loadCjkFont: async () => null,
			} satisfies PdfEngine,
		},
	],
})
export class PdfToolsModule {}
