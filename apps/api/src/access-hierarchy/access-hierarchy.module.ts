import { Module } from "@nestjs/common";
import { TrpcModule } from "../trpc/trpc.module";
import { AccessHierarchyRouter } from "./access-hierarchy.router";
import { AccessHierarchyService } from "./access-hierarchy.service";
import { MailInventoryService } from "./mail-inventory.service";

@Module({
	imports: [TrpcModule],
	providers: [
		AccessHierarchyService,
		MailInventoryService,
		AccessHierarchyRouter,
	],
	exports: [AccessHierarchyService, MailInventoryService],
})
export class AccessHierarchyModule {}
