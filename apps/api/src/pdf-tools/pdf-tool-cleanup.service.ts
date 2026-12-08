import {
	Inject,
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
} from "@nestjs/common";
import { pdfStorageRoot } from "./pdf-tool-storage";
import { PdfToolsService } from "./pdf-tools.service";
@Injectable()
export class PdfToolCleanupService
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(PdfToolCleanupService.name);
	private timer?: ReturnType<typeof setInterval>;
	private pending?: Promise<void>;
	constructor(
		@Inject(PdfToolsService) private readonly tools: PdfToolsService,
	) {}
	onApplicationBootstrap() {
		if (!pdfStorageRoot() || this.timer) return;
		const tick = () => {
			if (this.pending) return;
			this.pending = this.tools
				.cleanup()
				.catch(() => {
					this.logger.error("PDF 工具箱文件清理失败");
				})
				.finally(() => {
					this.pending = undefined;
				});
		};
		this.timer = setInterval(tick, 3600000);
		this.timer.unref();
		tick();
	}
	async onApplicationShutdown() {
		clearInterval(this.timer);
		await this.pending;
	}
}
