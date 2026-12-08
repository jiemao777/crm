import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { PDF_ENGINE, type PdfEngine } from "./pdf-engine.port";
import { PdfToolCleanupService } from "./pdf-tool-cleanup.service";
import * as engine from "./engine";
import { PdfToolsController } from "./pdf-tools.controller";
import { PdfToolsRouter } from "./pdf-tools.router";
import { PdfToolsService } from "./pdf-tools.service";
@Module({
	imports: [TrpcModule],
	controllers: [PdfToolsController],
	providers: [
		PdfToolsService,
		PdfToolsRouter,
		PdfToolCleanupService,
		{
			provide: PDF_ENGINE,
			useValue: { ...engine } satisfies PdfEngine,
		},
	],
})
export class PdfToolsModule {}
