import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { InjectDatabase } from "../database/database.constants";
import {
	customerListPreferenceInput,
	customerListPreferenceViewInput,
} from "./customer-list-preferences.contracts";

type Client = Pick<Db, "customerListPreference" | "customerSegment">;

function direction(value?: string | null): "asc" | "desc" | null {
	return value === "asc" || value === "desc" ? value : null;
}

@Injectable()
export class CustomerListPreferencesService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async authorize(db: Client, userId: string, view: string) {
		const access = new AccessService(this.db);
		const resource = view.startsWith("pool:") ? "customer_pool" : "company";
		const effective = await access.assert(userId, resource, "read");
		if (
			resource === "customer_pool" &&
			effective.enabled &&
			!grantScopes(effective.grants, resource, "read").includes("all")
		)
			throw new ForbiddenException("没有读取全部公海客户的权限");
		if (!view.startsWith("segment:")) return;
		const segment = await db.customerSegment.findFirst({
			where: { id: view.slice("segment:".length), userId },
			select: { id: true },
		});
		if (!segment) throw new NotFoundException("客群不存在或不属于当前用户");
	}

	async preference(
		userId: string,
		raw: z.infer<typeof customerListPreferenceViewInput>,
	) {
		const { view } = customerListPreferenceViewInput.parse(raw);
		await this.authorize(this.db, userId, view);
		const row = await this.db.customerListPreference.findUnique({
			where: { userId_view: { userId, view } },
		});
		return {
			view,
			hiddenColumns: row?.hiddenColumns ?? null,
			columnOrder: row?.columnOrder ?? [],
			sort: row?.sort ?? null,
			dir: direction(row?.dir),
			version: row?.version ?? null,
		};
	}

	async save(userId: string, raw: z.input<typeof customerListPreferenceInput>) {
		const input = customerListPreferenceInput.parse(raw);
		return this.db
			.$transaction(async (tx) => {
				await this.authorize(tx, userId, input.view);
				const current = await tx.customerListPreference.findUnique({
					where: { userId_view: { userId, view: input.view } },
				});
				if ((current?.version ?? null) !== input.version)
					throw new ConflictException("列设置已在其他窗口变化，请重新读取");
				const data = {
					hiddenColumns: input.hiddenColumns,
					columnOrder: input.columnOrder,
					sort: input.sort,
					dir: input.dir,
				};
				let saved: Awaited<
					ReturnType<Db["customerListPreference"]["findUniqueOrThrow"]>
				>;
				if (current) {
					const updated = await tx.customerListPreference.updateMany({
						where: {
							userId,
							view: input.view,
							version: input.version ?? undefined,
						},
						data: { ...data, version: { increment: 1 } },
					});
					if (updated.count !== 1)
						throw new ConflictException("列设置已在其他窗口变化，请重新读取");
					saved = await tx.customerListPreference.findUniqueOrThrow({
						where: { userId_view: { userId, view: input.view } },
					});
				} else {
					saved = await tx.customerListPreference.create({
						data: { ...data, userId, view: input.view },
					});
				}
				let appliedViews: string[] = [];
				if (input.applyToOtherViews) {
					const segments = await tx.customerSegment.findMany({
						where: { userId },
						select: { id: true },
					});
					const targets = [
						"scope:mine",
						"scope:all",
						"scope:followed",
						"dimension:group",
						"dimension:contactWindow",
						"dimension:customerStage",
						"dimension:continent",
						...segments.map((segment) => `segment:${segment.id}`),
					].filter((view) => view !== input.view);
					for (const view of targets) {
						const existing = await tx.customerListPreference.findUnique({
							where: { userId_view: { userId, view } },
						});
						if (existing) {
							await tx.customerListPreference.update({
								where: { userId_view: { userId, view } },
								data: {
									hiddenColumns: data.hiddenColumns,
									columnOrder: data.columnOrder,
									version: { increment: 1 },
								},
							});
						} else {
							await tx.customerListPreference.create({
								data: {
									userId,
									view,
									hiddenColumns: data.hiddenColumns,
									columnOrder: data.columnOrder,
									sort: null,
									dir: null,
								},
							});
						}
					}
					appliedViews = targets;
				}
				return {
					view: saved.view,
					hiddenColumns: saved.hiddenColumns,
					columnOrder: saved.columnOrder,
					sort: saved.sort,
					dir: direction(saved.dir),
					version: saved.version,
					...(appliedViews.length ? { appliedViews } : {}),
				};
			})
			.catch((error: unknown) => {
				if (
					error instanceof Prisma.PrismaClientKnownRequestError &&
					error.code === "P2002"
				)
					throw new ConflictException("列设置已在其他窗口变化，请重新读取");
				throw error;
			});
	}
}
