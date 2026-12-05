import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { fieldAllowed } from "@crm/db/customer-field-access";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { currentAccess } from "../access/access-context";
import {
	assertCompanyAccess,
	assertContactAccess,
	requireWorkspaceRole,
} from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	assertRequiredCustomFieldValues,
	CustomerFieldValueError,
	validateCustomFieldValues,
} from "./customer-field-values";
import {
	customerFieldDeleteInput,
	customerFieldGridInput,
	customerFieldListInput,
	customerFieldSaveInput,
	customerFieldValuesInput,
	customerFieldValuesLookupInput,
} from "./customer-fields.contracts";

const SELECT = {
	id: true,
	name: true,
	type: true,
	required: true,
	visible: true,
	editable: true,
	position: true,
	version: true,
} as const;

function normaliseStoredValues(
	stored: Prisma.JsonValue,
): Record<string, string | number | null> {
	if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
	const rows: Record<string, string | number | null> = {};
	for (const [key, value] of Object.entries(stored))
		rows[key] =
			typeof value === "string" || typeof value === "number"
				? value
				: value === null
					? null
					: JSON.stringify(value);
	return rows;
}

function mergeValues(
	existing: Prisma.JsonValue,
	values: Record<string, string | number | null>,
): Record<string, string | number | null> {
	const base =
		existing && typeof existing === "object" && !Array.isArray(existing)
			? (existing as Record<string, string | number | null>)
			: {};
	return { ...base, ...values };
}

@Injectable()
export class CustomerFieldsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async run<T>(
		userId: string,
		manage: boolean,
		operation: (tx: Prisma.TransactionClient) => Promise<T>,
	) {
		try {
			return await this.db.$transaction(
				async (tx) => {
					const role = await requireWorkspaceRole(tx as Db, userId);
					if (role !== "owner" && role !== "admin") {
						const permission = await new AccessService(tx as Db).effective(
							userId,
						);
						if (
							!permission.enabled ||
							!grantScopes(
								permission.grants,
								"settings",
								manage ? "manage_customer" : "read",
							).includes("all")
						)
							throw new ForbiddenException("没有访问自定义字段的权限");
					}
					return operation(tx);
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("自定义字段已变更，请重新加载");
			throw error;
		}
	}

	list(userId: string, raw: z.input<typeof customerFieldListInput>) {
		const input = customerFieldListInput.parse(raw);
		return this.run(userId, false, async (tx) => {
			const where = input.q
				? { name: { contains: input.q, mode: "insensitive" as const } }
				: {};
			const [total, rows] = await Promise.all([
				tx.customerFieldDefinition.count({ where }),
				tx.customerFieldDefinition.findMany({
					where,
					orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }],
					skip: (input.page - 1) * input.pageSize,
					take: input.pageSize,
					select: SELECT,
				}),
			]);
			return { total, page: input.page, pageSize: input.pageSize, rows };
		});
	}

	async createOptions(userId: string) {
		await new AccessService(this.db).assert(userId, "company", "create");
		const fields = await this.db.customerFieldDefinition.findMany({
			where: { visible: true, editable: true },
			orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }],
			select: {
				id: true,
				name: true,
				type: true,
				required: true,
				position: true,
			},
		});
		const policy = currentAccess()?.fieldAccess;
		return fields.filter((field) =>
			fieldAllowed(policy, "company", `custom_${field.id}`, "read"),
		);
	}

	save(userId: string, raw: z.input<typeof customerFieldSaveInput>) {
		const input = customerFieldSaveInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			const normalizedName = input.name
				.normalize("NFKC")
				.toLocaleLowerCase("en-US");
			if (!input.id) {
				const row = await tx.customerFieldDefinition.create({
					data: {
						name: input.name,
						normalizedName,
						type: input.type,
						required: input.required,
						visible: input.visible,
						editable: input.editable,
						position: input.position,
						createdById: userId,
					},
					select: SELECT,
				});
				await this.audit(
					tx,
					userId,
					"customer_field.create",
					row.id,
					null,
					row,
				);
				return row;
			}
			const before = await tx.customerFieldDefinition.findUnique({
				where: { id: input.id },
				select: { ...SELECT, version: true },
			});
			if (!before) throw new NotFoundException("自定义字段不存在");
			if (before.version !== input.version)
				throw new ConflictException("自定义字段已变更，请重新加载");
			const changed = await tx.customerFieldDefinition.updateMany({
				where: { id: input.id, version: input.version },
				data: {
					name: input.name,
					normalizedName,
					type: input.type,
					required: input.required,
					visible: input.visible,
					editable: input.editable,
					position: input.position,
					version: { increment: 1 },
				},
			});
			if (changed.count !== 1)
				throw new ConflictException("自定义字段已变更，请重新加载");
			const after = await tx.customerFieldDefinition.findUniqueOrThrow({
				where: { id: input.id },
				select: SELECT,
			});
			await this.audit(
				tx,
				userId,
				"customer_field.update",
				after.id,
				before,
				after,
			);
			return after;
		});
	}

	async grid(userId: string, raw: z.input<typeof customerFieldGridInput>) {
		const input = customerFieldGridInput.parse(raw);
		await requireWorkspaceRole(this.db, userId);
		const values: Record<string, Record<string, string | number | null>> = {};
		if (input.target === "COMPANY") {
			const scope = currentAccess()?.scopes.Company;
			const rows = await this.db.company.findMany({
				where: {
					id: { in: input.ids },
					...(scope ? { AND: [scope] } : {}),
				},
				select: { id: true, customFields: true },
			});
			for (const row of rows)
				values[row.id] = normaliseStoredValues(row.customFields);
			return { values };
		}
		const scope = currentAccess()?.scopes.Contact;
		const rows = await this.db.contact.findMany({
			where: {
				id: { in: input.ids },
				...(scope ? { AND: [scope] } : {}),
			},
			select: { id: true, customFields: true },
		});
		for (const row of rows)
			values[row.id] = normaliseStoredValues(row.customFields);
		return { values };
	}

	async values(
		userId: string,
		raw: z.input<typeof customerFieldValuesLookupInput>,
	) {
		const input = customerFieldValuesLookupInput.parse(raw);
		const row =
			input.target === "COMPANY"
				? await this.db.company
						.findUniqueOrThrow({
							where: {
								id: (await assertCompanyAccess(this.db, userId, input.id)).id,
							},
							select: { customFields: true },
						})
						.then((company) => company.customFields)
				: await this.db.contact
						.findUniqueOrThrow({
							where: {
								id: (await assertContactAccess(this.db, userId, input.id)).id,
							},
							select: { customFields: true },
						})
						.then((contact) => contact.customFields);
		return { values: normaliseStoredValues(row) };
	}

	setValues(userId: string, raw: z.input<typeof customerFieldValuesInput>) {
		const input = customerFieldValuesInput.parse(raw);
		return this.db.$transaction(async (tx) => {
			const definitions = await tx.customerFieldDefinition.findMany({
				where: { editable: true },
				select: { id: true, name: true, type: true, required: true },
			});
			let values: Record<string, string | number | null>;
			try {
				values = validateCustomFieldValues(definitions, input.values);
			} catch (error) {
				if (error instanceof CustomerFieldValueError)
					throw new BadRequestException(error.message);
				throw error;
			}
			if (input.target === "COMPANY") {
				const company = await assertCompanyAccess(tx as Db, userId, input.id);
				const before = await tx.company.findUniqueOrThrow({
					where: { id: company.id },
					select: { customFields: true },
				});
				let merged: Record<string, string | number | null>;
				try {
					merged = mergeValues(before.customFields, values);
					assertRequiredCustomFieldValues(definitions, merged);
				} catch (error) {
					if (error instanceof CustomerFieldValueError)
						throw new BadRequestException(error.message);
					throw error;
				}
				const updated = await tx.company.update({
					where: { id: company.id },
					data: { customFields: merged },
					select: { id: true, customFields: true },
				});
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						action: "customer_field.values",
						targetId: company.id,
						before: before.customFields ?? Prisma.DbNull,
						after: merged,
					},
				});
				return updated;
			}
			const contact = await assertContactAccess(tx as Db, userId, input.id);
			const before = await tx.contact.findUniqueOrThrow({
				where: { id: contact.id },
				select: { customFields: true },
			});
			let merged: Record<string, string | number | null>;
			try {
				merged = mergeValues(before.customFields, values);
				assertRequiredCustomFieldValues(definitions, merged);
			} catch (error) {
				if (error instanceof CustomerFieldValueError)
					throw new BadRequestException(error.message);
				throw error;
			}
			const updated = await tx.contact.update({
				where: { id: contact.id },
				data: { customFields: merged },
				select: { id: true, customFields: true },
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_field.values",
					targetId: contact.id,
					before: before.customFields ?? Prisma.DbNull,
					after: merged,
				},
			});
			return updated;
		});
	}

	delete(userId: string, raw: z.input<typeof customerFieldDeleteInput>) {
		const input = customerFieldDeleteInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			const before = await tx.customerFieldDefinition.findUnique({
				where: { id: input.id },
				select: SELECT,
			});
			if (!before) throw new NotFoundException("自定义字段不存在");
			if (before.version !== input.version)
				throw new ConflictException("自定义字段已变更，请重新加载");
			const deleted = await tx.customerFieldDefinition.deleteMany({
				where: { id: input.id, version: input.version },
			});
			if (deleted.count !== 1)
				throw new ConflictException("自定义字段已变更，请重新加载");
			await this.audit(
				tx,
				userId,
				"customer_field.delete",
				input.id,
				before,
				null,
			);
			return { id: input.id };
		});
	}

	private async audit(
		tx: Prisma.TransactionClient,
		actorId: string,
		action: string,
		targetId: string,
		before: unknown,
		after: unknown,
	) {
		await tx.accessAudit.create({
			data: {
				actorId,
				action,
				targetId,
				before: before ?? Prisma.DbNull,
				after: after ?? Prisma.DbNull,
			},
		});
	}
}
