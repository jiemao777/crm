import { join } from "node:path";
import { isWorkspaceAdmin } from "@crm/auth";
import type { Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	PDF_TOOL_MAX_SEALS,
	PDF_TOOL_MAX_SEAL_BYTES,
	PDF_TOOL_MAX_SEAL_DIMENSION,
	pdfToolSealCreateInput,
	type pdfToolListInput,
} from "@crm/db/pdf-tools-contracts";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { deleteCustomerDocumentStorage } from "../companies/customer-document-storage";
import { validatedPng } from "./pdf-tool-signatures";
import {
	PdfToolFailure,
	readPdf,
	requirePdfStorage,
	storePdf,
} from "./pdf-tool-storage";

type Tx = Prisma.TransactionClient;
type Transaction = <T>(
	userId: string,
	action: (tx: Tx) => Promise<T>,
) => Promise<T>;
const active = { organizationId: WORKSPACE_ID, deletedAt: null };
const metadata = {
	id: true,
	name: true,
	width: true,
	height: true,
	createdAt: true,
} as const;

export function sealRoot() {
	return join(requirePdfStorage(), "seals");
}

export async function sealAccess(tx: Tx, userId: string) {
	const access = await AccessService.effective(tx, userId);
	const manageSeals = isWorkspaceAdmin(access.systemRole);
	return {
		manageSeals,
		seals:
			manageSeals ||
			grantScopes(access.grants, "settings", "use_company_seal").includes(
				"all",
			),
	};
}

export async function requireSealAccess(
	tx: Tx,
	userId: string,
	permission: "manageSeals" | "seals",
) {
	if (!(await sealAccess(tx, userId))[permission])
		throw new PdfToolFailure("SEAL_FORBIDDEN");
}

export async function activeSeal(tx: Tx, id: string) {
	const row = await tx.pdfToolSeal.findFirst({ where: { ...active, id } });
	if (!row) throw new PdfToolFailure("SEAL_NOT_FOUND");
	return row;
}

export class PdfToolSeals {
	constructor(private readonly transaction: Transaction) {}

	list(userId: string) {
		return this.transaction(userId, async (tx) => {
			await requireSealAccess(tx, userId, "seals");
			return tx.pdfToolSeal.findMany({
				where: active,
				select: metadata,
				orderBy: [{ name: "asc" }, { id: "asc" }],
			});
		});
	}

	async create(userId: string, input: z.infer<typeof pdfToolSealCreateInput>) {
		await this.transaction(userId, (tx) =>
			requireSealAccess(tx, userId, "manageSeals"),
		);
		const parsed = pdfToolSealCreateInput.safeParse(input);
		if (!parsed.success) throw new PdfToolFailure("IMAGE_INVALID");
		const { bytes, ...image } = validatedPng(
			parsed.data,
			PDF_TOOL_MAX_SEAL_BYTES,
			PDF_TOOL_MAX_SEAL_DIMENSION,
		);
		return storePdf(sealRoot(), bytes, (file) =>
			this.transaction(userId, async (tx) => {
				await requireSealAccess(tx, userId, "manageSeals");
				if (
					(await tx.pdfToolSeal.count({ where: active })) >= PDF_TOOL_MAX_SEALS
				)
					throw new PdfToolFailure("SEAL_LIMIT");
				return tx.pdfToolSeal.create({
					data: { ...active, ...file, ...image },
					select: metadata,
				});
			}),
		);
	}

	read(userId: string, id: string) {
		return this.transaction(userId, async (tx) => {
			await requireSealAccess(tx, userId, "seals");
			const row = await activeSeal(tx, id);
			return {
				bytes: await readPdf(sealRoot(), row, "SEAL_NOT_FOUND"),
				name: row.name + ".png",
			};
		});
	}

	rename(userId: string, id: string, name: string) {
		return this.transaction(userId, async (tx) => {
			await requireSealAccess(tx, userId, "manageSeals");
			await activeSeal(tx, id);
			return tx.pdfToolSeal.update({
				where: { ...active, id },
				data: { name },
				select: metadata,
			});
		});
	}

	async remove(userId: string, id: string) {
		const row = await this.transaction(userId, async (tx) => {
			await requireSealAccess(tx, userId, "manageSeals");
			const found = await tx.pdfToolSeal.findFirst({
				where: { id, organizationId: WORKSPACE_ID },
			});
			if (!found) throw new PdfToolFailure("SEAL_NOT_FOUND");
			if (!found.deletedAt)
				await tx.pdfToolSeal.update({
					where: { ...active, id },
					data: { deletedAt: new Date() },
				});
			return found;
		});
		await deleteCustomerDocumentStorage(sealRoot(), row.storageKey);
		return { id };
	}

	logs(userId: string, input: z.output<typeof pdfToolListInput>) {
		return this.transaction(userId, async (tx) => {
			await requireSealAccess(tx, userId, "manageSeals");
			const rows = await tx.pdfToolSealLog.findMany({
				where: { organizationId: WORKSPACE_ID },
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				...(input.cursor && {
					cursor: { id: input.cursor, organizationId: WORKSPACE_ID },
					skip: 1,
				}),
				take: input.limit + 1,
			});
			const items = rows.slice(0, input.limit);
			return {
				items,
				nextCursor: rows.length > input.limit ? items.at(-1)!.id : null,
			};
		});
	}
}
