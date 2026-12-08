import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import * as engine from "./engine";
import { PDF_ENGINE, type PdfEngine } from "./pdf-engine.port";
import { PdfOcrController } from "./pdf-ocr.controller";
import { PdfToolCleanupService } from "./pdf-tool-cleanup.service";
import { PdfToolsController } from "./pdf-tools.controller";
import { PdfToolsRouter } from "./pdf-tools.router";
import { PdfToolsService } from "./pdf-tools.service";
import { PdfToolsPhase3Controller } from "./pdf-tools-phase3.controller";
import { PdfToolsPhase3Router } from "./pdf-tools-phase3.router";
import { PdfToolsPhase3Service } from "./pdf-tools-phase3.service";
import { Phase3EngineAdapter } from "./phase3-engine.adapter";
import { PDF_PHASE3_ENGINE } from "./phase3-engine.port";
import { PdfConvertJobs } from "./phase3-jobs";
@Module({
	imports: [TrpcModule],
	controllers: [PdfToolsController, PdfOcrController, PdfToolsPhase3Controller],
	providers: [
		PdfToolsService,
		PdfToolsRouter,
		PdfToolsPhase3Service,
		PdfToolsPhase3Router,
		PdfConvertJobs,
		PdfToolCleanupService,
		{
			provide: PDF_ENGINE,
			useValue: { ...engine } satisfies PdfEngine,
		},
		{
			provide: PDF_PHASE3_ENGINE,
			useFactory: () => new Phase3EngineAdapter(),
		},
	],
})
export class PdfToolsModule {}
