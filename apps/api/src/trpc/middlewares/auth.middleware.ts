import type { Db } from "@crm/db";
import {
	readWorkspaceAiEnabled,
	WORKSPACE_AI_DISABLED,
} from "@crm/db/settings";
import { Inject, Injectable } from "@nestjs/common";
import { TRPCError } from "@trpc/server";
import type {
	MiddlewareOptions,
	MiddlewareResponse,
	TRPCMiddleware,
} from "nestjs-trpc";
import { AccessService } from "../../access/access.service";
import { withAccess } from "../../access/access-context";
import { authenticatedAccessContext } from "../../access/authenticated-access-context";
import { InjectDatabase } from "../../database/database.constants";
import { setRequestUserId } from "../../logging/request-context";
import type { AuthedTrpcContext, BaseTrpcContext } from "../context.types";
import { readTrpcSession } from "../trpc.context";

const aiProcedures = new Set([
	"companies.aiExtract",
	"companies.generateCustomerAnalysis",
	"companies.generateMonitorMail",
	"companies.refreshMonitor",
	"companies.research",
	"crmAssistant.applySetup",
	"crmAssistant.draft",
	"crmAssistant.polish",
	"crmAssistant.suggestSetup",
	"google.assistMail",
	"google.readMailAssist",
	"google.saveMailSummary",
	"mailCustomer.saveResearch",
	"settings.testAgentProvider",
]);

@Injectable()
export class AuthMiddleware implements TRPCMiddleware {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	async use(opts: MiddlewareOptions): Promise<MiddlewareResponse> {
		const ctx = opts.ctx as BaseTrpcContext;
		const user = ctx.session?.user;

		if (!user) {
			throw new TRPCError({ code: "UNAUTHORIZED" });
		}

		if (
			opts.path === "mailSharing.grantMessage" ||
			opts.path.startsWith("customerRecycle.") ||
			opts.path.startsWith("customerExportJobs.") ||
			opts.path.startsWith("pdfTools.") ||
			opts.path.startsWith("products.") ||
			opts.path.startsWith("suppliers.") ||
			opts.path.startsWith("partnerReviews.") ||
			opts.path.startsWith("purchaseOrders.") ||
			opts.path.startsWith("shipments.") ||
			[
				"companies.documentMove",
				"customerPool.documentMove",
				"companies.documentSelection",
				"customerPool.documentSelection",
				"companies.createSchedule",
				"companies.updateSchedule",
				"companies.cancelSchedule",
				"companies.scheduleDetail",
				"companies.scheduleOccurrences",
				"companies.scheduleParticipantOptions",
				"companies.schedules",
				"companies.myScheduleReminders",
				"companies.scheduleDesktopNotifications",
				"companies.acknowledgeScheduleDesktop",
				"companies.scheduleNotificationPreferences",
				"companies.scheduleEditorPreferences",
				"companies.saveScheduleEditorPreferences",
				"companies.saveScheduleNotificationPreferences",
				"companies.markScheduleReminderRead",
			].includes(opts.path)
		) {
			const active = await (ctx.authentication?.readSession() ??
				readTrpcSession(ctx.req));
			if (
				!active ||
				active.user.id !== user.id ||
				active.session.id !== ctx.session?.session.id
			)
				throw new TRPCError({ code: "UNAUTHORIZED" });
		}

		const authorization =
			ctx.authentication?.authorization ??
			this.access.requestAuthorization(user.id);
		if (ctx.authentication) ctx.authentication.authorization = authorization;
		await authorization.role();
		const access = await authenticatedAccessContext(
			this.db,
			this.access,
			user.id,
			opts.path,
			opts.type === "mutation",
			authorization,
		);
		if (aiProcedures.has(opts.path) && !(await readWorkspaceAiEnabled(this.db)))
			throw new TRPCError({
				code: "PRECONDITION_FAILED",
				message: WORKSPACE_AI_DISABLED,
			});
		setRequestUserId(user.id);
		const nextCtx: AuthedTrpcContext = { ...ctx, user };
		return access
			? withAccess(access, () => opts.next({ ctx: nextCtx }))
			: opts.next({ ctx: nextCtx });
	}
}
