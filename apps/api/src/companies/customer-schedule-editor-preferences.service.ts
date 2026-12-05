import { type Db, Prisma } from "@crm/db";
import { ConflictException, Injectable } from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";

export const customerScheduleEditorPreferenceInput = z
	.object({
		defaultFullEditor: z.boolean(),
		version: z.number().int().positive().nullable(),
	})
	.strict();

@Injectable()
export class CustomerScheduleEditorPreferencesService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	private async authorize(db: Db, userId: string) {
		await requireWorkspaceRole(db, userId);
		await new AccessService(db).assert(userId, "company", "read");
	}
	async preferences(userId: string) {
		await this.authorize(this.db, userId);
		const row = await this.db.customerScheduleEditorPreference.findUnique({
			where: { userId },
		});
		return {
			defaultFullEditor: row?.defaultFullEditor ?? false,
			version: row?.version ?? null,
		};
	}
	async save(
		userId: string,
		raw: z.infer<typeof customerScheduleEditorPreferenceInput>,
	) {
		const input = customerScheduleEditorPreferenceInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await this.authorize(tx as Db, userId);
					const current = await tx.customerScheduleEditorPreference.findUnique({
						where: { userId },
					});
					if ((current?.version ?? null) !== input.version)
						throw new ConflictException("日程编辑偏好已变化，请重新读取");
					if (current?.defaultFullEditor === input.defaultFullEditor)
						return {
							defaultFullEditor: current.defaultFullEditor,
							version: current.version,
						};
					const saved = current
						? await tx.customerScheduleEditorPreference.update({
								where: { userId },
								data: {
									defaultFullEditor: input.defaultFullEditor,
									version: { increment: 1 },
								},
							})
						: await tx.customerScheduleEditorPreference.create({
								data: { userId, defaultFullEditor: input.defaultFullEditor },
							});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							targetId: userId,
							action: "customer_schedule.editor_preferences_saved",
							before: {
								defaultFullEditor: current?.defaultFullEditor ?? false,
								version: current?.version ?? null,
							},
							after: {
								defaultFullEditor: saved.defaultFullEditor,
								version: saved.version,
							},
						},
					});
					return {
						defaultFullEditor: saved.defaultFullEditor,
						version: saved.version,
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2034"].includes(error.code)
			)
				throw new ConflictException("日程编辑偏好已变化，请重新读取");
			throw error;
		}
	}
}
