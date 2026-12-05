import type { Db } from "@crm/db";
import { Injectable, NotFoundException } from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	activityTemplateDeleteInput,
	activityTemplateSaveInput,
} from "./activities.contracts";

const SELECT = {
	id: true,
	name: true,
	body: true,
	kind: true,
	createdById: true,
	updatedAt: true,
} as const;

@Injectable()
export class ActivityTemplatesService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await new AccessService(this.db).assert(userId, "followup", "read");
		return this.db.activityTemplate.findMany({
			orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
			select: SELECT,
		});
	}

	async save(userId: string, raw: z.input<typeof activityTemplateSaveInput>) {
		const input = activityTemplateSaveInput.parse(raw);
		await requireWorkspaceRole(this.db, userId);
		const access = new AccessService(this.db);
		await access.assert(userId, "followup", input.id ? "update" : "create");
		if (!input.id)
			return this.db.activityTemplate.create({
				data: {
					name: input.name,
					body: input.body,
					kind: input.kind ?? null,
					createdById: userId,
				},
				select: SELECT,
			});
		const existing = await this.db.activityTemplate.findUnique({
			where: { id: input.id },
			select: { id: true },
		});
		if (!existing) throw new NotFoundException("跟进模板不存在");
		return this.db.activityTemplate.update({
			where: { id: input.id },
			data: { name: input.name, body: input.body, kind: input.kind ?? null },
			select: SELECT,
		});
	}

	async delete(
		userId: string,
		raw: z.input<typeof activityTemplateDeleteInput>,
	) {
		const input = activityTemplateDeleteInput.parse(raw);
		await requireWorkspaceRole(this.db, userId);
		await new AccessService(this.db).assert(userId, "followup", "delete");
		const deleted = await this.db.activityTemplate.deleteMany({
			where: { id: input.id },
		});
		if (deleted.count === 0) throw new NotFoundException("跟进模板不存在");
		return { id: input.id };
	}
}
