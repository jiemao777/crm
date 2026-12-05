import { type Db, Prisma, RecordSource } from "@crm/db";
import {
	assertCustomerCapacityAvailable,
	CustomerCapacityExceededError,
} from "@crm/db/customer-capacity";
import {
	assertCustomerDuplicateAllowed,
	assertStoredCustomerDuplicateAllowed,
	assertStoredCustomerPoolOwnership,
	CustomerDuplicateRejectedError,
	CustomerDuplicateScopeError,
	readCustomerDuplicateScope,
	resolveNewCustomerPoolGroup,
} from "@crm/db/customer-duplicate-check";
import { customerDuplicateConfirmation } from "@crm/db/customer-duplicate-policy";
import { customerBuiltinRequiredError } from "@crm/db/customer-field-access";
import { resolveCustomerImportCountry } from "@crm/db/customer-import-countries";
import {
	CustomerNumberExhaustedError,
	reserveCustomerNumber,
} from "@crm/db/customer-number";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import {
	BadRequestException,
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { currentAccess, withAccess } from "../access/access-context";
import { requireContactIntakeAllowed } from "../contacts/contact-intake-policy";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	requireCustomerAssignmentAccess,
	requireCustomerPoolGroupAccess,
} from "./customer-assignment-access";
import { visibleTransferFields } from "./customer-field-transfer";
import { CustomerFieldValueError } from "./customer-field-values";
import {
	customerImportJobTarget,
	customerImportTargetContext,
	requireCustomerImportPoolUpdate,
} from "./customer-import-access";
import {
	assertImportFieldSnapshot,
	importCustomFieldValues,
} from "./customer-import-custom-fields";
import { CustomerImportDuplicateConflict } from "./customer-import-duplicate-conflict";
import { customerImportCompanyContentSignature } from "./customer-import-grouping";
import { assertCustomerImportOrganizationSnapshot } from "./customer-import-organization-snapshot";
import { CustomerImportPoolGroupSelectionRequired } from "./customer-import-pool-group";
import { customerImportRecordInput } from "./customer-import-record";
import {
	CustomerImportStageSelectionRequired,
	normalizeCustomerImportStageName,
} from "./customer-import-stage";
import { CustomerImportTagSelectionRequired } from "./customer-import-tags";
import { resolveCustomerSourceValue } from "./customer-source-value";
import { customerTagReadScope } from "./customer-tags.logic";

export { CustomerImportDuplicateConflict } from "./customer-import-duplicate-conflict";

@Injectable()
export class CustomerImportWriterService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	async write(
		userId: string,
		jobId: string,
		rowId: string,
		leaseToken: string,
		confirmation?: z.infer<typeof customerDuplicateConfirmation>,
	) {
		await requireWorkspaceRole(this.db, userId);
		const target = await customerImportJobTarget(this.db, userId, jobId);
		const context = await customerImportTargetContext(
			this.db,
			this.access,
			userId,
			target,
		);
		const operation = () =>
			this.db.$transaction(
				async (tx) => {
					const organization = await readCustomerDuplicateScope(tx);
					const now = new Date();
					const owned = await tx.customerImportJob.updateMany({
						where: {
							id: jobId,
							createdById: userId,
							status: "RUNNING",
							leaseToken,
							leaseExpiresAt: { gt: now },
						},
						data: { leaseExpiresAt: new Date(now.getTime() + 60_000) },
					});
					if (owned.count !== 1)
						throw new ConflictException("导入任务租约已失效，请重新加载");
					const row = await tx.customerImportRow.findFirst({
						where: { id: rowId, jobId, job: { createdById: userId } },
						select: {
							id: true,
							recordNumber: true,
							status: true,
							data: true,
							companyId: true,
							contactId: true,
						},
					});
					if (!row) throw new NotFoundException("导入记录不存在");
					if (row.status !== "PENDING")
						return {
							rowId: row.id,
							status: row.status,
							companyId: row.companyId,
							contactId: row.contactId,
						};
					const input = customerImportRecordInput.parse(row.data);
					if (
						input.customerNumber?.trim() &&
						currentAccess()?.fieldAccess?.workspaceHidden?.includes(
							"customerNumber",
						)
					)
						throw new BadRequestException("客户编号已隐藏，请移除导入映射");
					let customFields: Record<string, string | number | null> | undefined;
					if (
						input.customFieldDefinitions !== undefined ||
						input.customFields !== undefined
					) {
						const currentFields = await visibleTransferFields(tx);
						assertImportFieldSnapshot(
							currentFields,
							input.customFieldDefinitions,
						);
						try {
							customFields = importCustomFieldValues(
								currentFields,
								input.customFields ?? {},
							);
						} catch (error) {
							if (error instanceof CustomerFieldValueError)
								throw new BadRequestException(error.message);
							throw error;
						}
					}
					await assertCustomerImportOrganizationSnapshot(tx, userId, input);
					if (input.importTarget !== target)
						throw new BadRequestException("导入目标快照不一致，请重新预览");
					const publicPool = target === "PUBLIC";
					if (input.poolGroupName && (!publicPool || !input.poolGroupSelection))
						throw new CustomerImportPoolGroupSelectionRequired(
							"公海分组快照缺失或导入目标无效，请重新预览",
						);
					if (
						publicPool &&
						(input.tagSelections.length || input.poolGroupSelection)
					)
						await requireCustomerImportPoolUpdate(
							tx as Db,
							this.access,
							userId,
						);
					if (input.poolGroupSelection) {
						const selected = input.poolGroupSelection;
						const group = await tx.customerGroup.findUnique({
							where: { id: selected.id },
							select: { id: true, name: true, parentId: true, version: true },
						});
						if (
							!publicPool ||
							!group ||
							group.name !== selected.name ||
							group.parentId !== selected.parentId ||
							group.version !== selected.version
						)
							throw new CustomerImportPoolGroupSelectionRequired(
								"公海分组配置已变化，请重新预览后导入",
							);
					}
					if (input.tagNames && !input.tagSelections.length)
						throw new CustomerImportTagSelectionRequired(
							"导入标签快照缺失，请重新预览",
						);
					const tagContext = input.tagSelections.length
						? publicPool
							? context
							: await this.access.requestContext(
									userId,
									"companies.update",
									true,
								)
						: null;
					if (input.tagSelections.length) {
						const tags = await tx.customerTag.findMany({
							where: {
								AND: [
									{ id: { in: input.tagSelections.map((tag) => tag.id) } },
									customerTagReadScope(userId),
								],
							},
							select: {
								id: true,
								name: true,
								version: true,
								scope: true,
								ownerId: true,
							},
						});
						if (
							tags.length !== input.tagSelections.length ||
							input.tagSelections.some(
								(selection) =>
									!tags.some(
										(tag) =>
											tag.id === selection.id &&
											tag.name === selection.name &&
											tag.version === selection.version &&
											tag.scope === selection.scope &&
											tag.ownerId === selection.ownerId,
									),
							)
						)
							throw new CustomerImportTagSelectionRequired(
								"标签配置或可见范围已变化，请重新预览后导入",
							);
					}
					if (input.customerStageName) {
						const stage = input.customerStageId
							? await tx.customerStage.findUnique({
									where: { id: input.customerStageId },
									select: { name: true, version: true },
								})
							: null;
						if (
							!stage ||
							stage.version !== input.customerStageVersion ||
							normalizeCustomerImportStageName(stage.name) !==
								normalizeCustomerImportStageName(input.customerStageName)
						)
							throw new CustomerImportStageSelectionRequired(
								"客户阶段配置已变化，请重新预览后导入",
							);
					}
					const country = resolveCustomerImportCountry(input.country);
					if (country === null)
						throw new BadRequestException("国家地区不符合导入规范");
					if (input.contact)
						await requireContactIntakeAllowed(tx, input.contact.email);
					const leadSource = await resolveCustomerSourceValue(
						tx,
						input.leadSource,
						input.customerType === undefined || input.customerType === "LEAD"
							? "LEAD"
							: "CUSTOMER",
					);
					const contactContext = input.contact
						? await this.access.requestContext(userId, "contacts.create", true)
						: null;
					let company: { id: string; customerType: string };
					if (input.groupRootRecordNumber !== undefined) {
						if (
							!input.contact ||
							input.groupRootRecordNumber >= row.recordNumber
						)
							throw new BadRequestException("客户分组快照无效，请重新预览");
						if (!publicPool)
							await this.access.assert(userId, "company", "read");
						const scope = publicPool
							? {}
							: await this.access.scope(userId, "company", "read");
						const root = await tx.customerImportRow.findFirst({
							where: {
								jobId,
								recordNumber: input.groupRootRecordNumber,
								status: "IMPORTED",
								job: { createdById: userId },
							},
							select: { id: true, companyId: true, data: true },
						});
						if (!root?.companyId)
							throw new BadRequestException(
								"同一客户的首条记录未导入成功，未添加联系人",
							);
						const rootInput = customerImportRecordInput.parse(root.data);
						if (
							rootInput.groupRootRecordNumber !== undefined ||
							customerImportCompanyContentSignature(rootInput) !==
								customerImportCompanyContentSignature(input)
						)
							throw new BadRequestException("客户分组快照不一致，请重新预览");
						if (
							!(await customerTaskIsActive(
								tx,
								{ companyId: root.companyId },
								true,
							))
						)
							throw new BadRequestException(
								"导入客户已不在可操作范围，未添加联系人",
							);
						const parent = await tx.company.findFirst({
							where: {
								AND: [
									{
										id: root.companyId,
										importRowId: root.id,
										ownerId: publicPool ? null : userId,
										poolState: target,
										...(organization.enabled
											? { poolGroupId: input.poolGroupId ?? null }
											: {}),
									},
									scope,
								],
							},
							select: { id: true, customerType: true },
						});
						if (!parent)
							throw new BadRequestException(
								"导入客户已不在可操作范围，未添加联系人",
							);
						company = parent;
						await assertStoredCustomerPoolOwnership(tx, parent.id);
					} else {
						const poolGroupId = await resolveNewCustomerPoolGroup(tx, {
							ownerId: publicPool ? null : userId,
							poolGroupId: input.poolGroupId,
						});
						if (!publicPool) await assertCustomerCapacityAvailable(tx, userId);
						company = await tx.company.create({
							data: {
								importRowId: row.id,
								...(customFields ? { customFields } : {}),
								poolGroupId,
								name: input.name.trim(),
								shortName: input.shortName ?? null,
								customerNumber: await reserveCustomerNumber(
									tx,
									input.customerNumber,
								),
								address: input.address ?? null,
								domain: input.domain ?? null,
								website:
									input.website ??
									(input.domain ? `https://${input.domain}` : null),
								country: country?.chinese ?? null,
								countryCode: country?.iso2 ?? null,
								phone: input.phone ?? null,
								fax: input.fax ?? null,
								description: input.description ?? null,
								ownerId: publicPool ? null : userId,
								poolState: target,
								followingMembers: publicPool
									? undefined
									: { create: { userId, grantedById: userId } },
								poolEnteredAt: publicPool ? now : null,
								poolEntryMethod: publicPool ? "MANUAL" : null,
								customerType: input.customerType ?? "LEAD",
								customerStageId: input.customerStageId ?? null,
								customerLevel: input.customerLevel ?? null,
								leadSource,
								industry: input.industry ?? null,
								productInterest: input.productInterest ?? null,
								source: RecordSource.IMPORT,
							},
							select: { id: true, customerType: true },
						});
					}
					let contactId: string | null = null;
					if (
						input.tagSelections.length &&
						input.groupRootRecordNumber === undefined
					) {
						const assignTags = async () => {
							if (publicPool)
								await requireCustomerPoolGroupAccess(tx as Db, userId, [
									company.id,
								]);
							else
								await requireCustomerAssignmentAccess(
									tx as Db,
									userId,
									company.id,
								);
							await tx.customerTagAssignment.createMany({
								data: input.tagSelections.map((tag) => ({
									companyId: company.id,
									tagId: tag.id,
									createdById: userId,
								})),
							});
						};
						if (tagContext) await withAccess(tagContext, assignTags);
						else await assignTags();
					}
					if (
						input.groupRootRecordNumber === undefined &&
						input.poolGroupSelection
					) {
						await requireCustomerPoolGroupAccess(tx as Db, userId, [
							company.id,
						]);
						await tx.customerGroupMembership.create({
							data: {
								companyId: company.id,
								groupId: input.poolGroupSelection.id,
								createdById: userId,
							},
						});
					}
					if (publicPool && input.groupRootRecordNumber === undefined)
						await tx.accessAudit.create({
							data: {
								actorId: userId,
								action: "customer.import.public_create",
								targetId: company.id,
								after: {
									jobId,
									recordNumber: row.recordNumber,
									poolState: "PUBLIC",
									ownerId: null,
									groupId: input.poolGroupSelection?.id ?? null,
								},
							},
						});
					if (input.contact) {
						const contactInput = input.contact;
						const createContact = () =>
							tx.contact.create({
								data: {
									firstName: contactInput.firstName,
									lastName: contactInput.lastName || null,
									email: contactInput.email?.toLowerCase() || null,
									phone: contactInput.phone || null,
									title: contactInput.title || null,
									linkedinUrl: contactInput.linkedinUrl || null,
									twitterUrl: contactInput.twitterUrl || null,
									facebookUrl: contactInput.facebookUrl || null,
									gender: contactInput.gender || null,
									notes: contactInput.notes || null,
									companyId: company.id,
									ownerId: userId,
									source: RecordSource.IMPORT,
								},
								select: { id: true },
							});
						const contact = contactContext
							? await withAccess(contactContext, createContact)
							: await createContact();
						contactId = contact.id;
						await tx.company.updateMany({
							where: { id: company.id, primaryContactId: null },
							data: { primaryContactId: contactId },
						});
					}
					if (input.groupRootRecordNumber === undefined)
						await assertStoredCustomerDuplicateAllowed(
							tx,
							company.id,
							confirmation,
							undefined,
							true,
						);
					else if (contactId && input.contact)
						await assertCustomerDuplicateAllowed(tx, {
							scenario: company.customerType === "LEAD" ? "LEAD" : "CUSTOMER",
							values: {
								email: [input.contact.email?.toLowerCase() || null],
								contactPhone: [input.contact.phone || null],
								socialPlatform: [
									input.contact.linkedinUrl || null,
									input.contact.twitterUrl || null,
									input.contact.facebookUrl || null,
								],
							},
							excludeCompanyId: company.id,
							confirmation,
						});
					await tx.customerImportRow.update({
						where: { id: row.id, status: "PENDING" },
						data: {
							status: "IMPORTED",
							companyId: company.id,
							contactId,
							contactCreated: contactId !== null,
							errors: [],
						},
					});
					return {
						rowId: row.id,
						status: "IMPORTED" as const,
						companyId: company.id,
						contactId,
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		try {
			return await (context ? withAccess(context, operation) : operation());
		} catch (error) {
			const missing = customerBuiltinRequiredError(error);
			if (missing)
				throw new BadRequestException(`请填写必填字段：${missing[1]}`);
			if (error instanceof CustomerDuplicateScopeError)
				throw new ConflictException(error.message);
			if (error instanceof CustomerDuplicateRejectedError)
				throw new CustomerImportDuplicateConflict(error, rowId);
			if (error instanceof CustomerNumberExhaustedError)
				throw new BadRequestException(error.message);
			if (error instanceof CustomerCapacityExceededError)
				throw new BadRequestException(error.message);
			throw error;
		}
	}
}
