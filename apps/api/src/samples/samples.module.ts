import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { SamplesRouter } from "./samples.router";
import { SamplesService } from "./samples.service";

@Module({
	imports: [TrpcModule],
	providers: [SamplesRouter, SamplesService],
	exports: [SamplesService],
})
export class SamplesModule {}
