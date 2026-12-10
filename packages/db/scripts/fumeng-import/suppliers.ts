import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { link, readFile, realpath, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";
import {
	customerDocumentStoragePath,
	customerDocumentStorageRoot,
	readCustomerDocument,
	writeCustomerDocument,
} from "../../../../apps/api/src/companies/customer-document-storage";
import { Prisma, PrismaClient } from "../../src/generated/prisma/client";

const stage = fileURLToPath(
	new URL("../../../../.scratch/fumeng-merge/", import.meta.url),
);
const sourceName = "fumeng_snapshot_20261121";
const { values } = parseArgs({
	options: {
		target: { type: "string" },
		apply: { type: "boolean" },
		report: { type: "string" },
	},
});
const uuid = z.guid();
const sha = z.string().regex(/^[0-9a-f]{64}$/);
const lineageSchema = z.object({
	suppliers: z.array(z.object({ id: uuid, result: z.string() })),
});
const productBindingsSchema = z.record(
	uuid,
	z.object({
		targetProductId: z.string().min(1),
		sourceSpecification: z.string().trim().min(1),
		sourceUnit: z.string().trim().min(1),
		evidenceRef: z.string().trim().min(1),
	}),
);
const fileSchema = z.array(
	z.object({
		documentId: uuid,
		sha256: sha.nullable(),
		history: z.boolean(),
		result: z.string(),
	}),
);

type Text = string | null;
type SourceRow = {
	id: string;
	created_at: string;
	updated_at: string;
	deleted_at: Text;
};
type Supplier = SourceRow & {
	supplier_code: string;
	company_name: string;
	short_name: Text;
	legal_name: Text;
	country_code: Text;
	province: Text;
	city: Text;
	address: Text;
	website: Text;
	email: Text;
	phone: Text;
	whatsapp: Text;
	status: string;
	default_currency: Text;
	payment_terms: Text;
	payment_net_days: number | null;
	incoterm: Text;
	product_scope: Text;
	internal_summary: Text;
};
type Child = SourceRow & { supplier_id: string };
type Contact = Child & {
	name: string;
	position: Text;
	department: Text;
	email: Text;
	phone: Text;
	mobile: Text;
	whatsapp: Text;
	fax: Text;
	is_primary: boolean;
	notes: Text;
	legacy_fid: number | null;
};
type Bank = Child & {
	account_no: string;
	bank_name: string;
	bank_name_en: Text;
	bank_address: Text;
	bank_phone: Text;
	swift_code: Text;
	is_default: boolean;
	notes: Text;
	confirmed: boolean;
};
type Link = Child & {
	product_id: string;
	product_code: string;
	product_model: Text;
	product_specification: Text;
	product_unit: Text;
	supplier_sku: Text;
	supplier_product_name: Text;
	moq: Text;
	moq_unit: Text;
	lead_time_days: number | null;
	notes: Text;
};
type Price = SourceRow & {
	supplier_product_id: string;
	currency: string;
	unit_price: string;
	price_unit: string;
	moq: Text;
	incoterm: Text;
	quote_date: string;
	valid_until: Text;
	notes: Text;
	confirmed: boolean;
};
type Document = Child & {
	file_name: string;
	file_size: string;
	title: Text;
	document_type: string;
	mime_type: Text;
};
type Group =
	| "suppliers"
	| "contacts"
	| "accounts"
	| "products"
	| "prices"
	| "documents";

class ImportError extends Error {}

function digest(data: Uint8Array) {
	return createHash("sha256").update(data).digest("hex");
}

function documentKey(id: string) {
	const hex = digest(Buffer.from(`fumeng-supplier-document:${id}`));
	const variant = ((Number.parseInt(hex.slice(16, 17), 16) & 3) | 8).toString(
		16,
	);
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const canonicalCode = (value: string) =>
	value.trim().normalize("NFKC").toUpperCase();
const origin = (id: string) => ({
	legacySource: "FUMENG" as const,
	legacySourceId: id,
});
const identity = (kind: Group, id: string) => `fumeng-${kind}-${id}`;
const timestamps = (row: SourceRow) => ({
	createdAt: new Date(row.created_at),
	updatedAt: new Date(row.updated_at),
});

async function readSnapshot(source: PrismaClient) {
	return source.$transaction(async (tx) => {
		await tx.$executeRaw`SET TRANSACTION READ ONLY`;
		const [guard] = await tx.$queryRaw<{ db: string; read_only: string }[]>`
			SELECT current_database() AS db, current_setting('transaction_read_only') AS read_only`;
		if (guard?.db !== sourceName || guard.read_only !== "on")
			throw new ImportError("孚盟来源快照必须为只读");
		const suppliers = await tx.$queryRaw<
			{ row: Supplier }[]
		>`SELECT to_jsonb(s) AS row FROM suppliers s ORDER BY id`;
		const contacts = await tx.$queryRaw<
			{ row: Contact }[]
		>`SELECT to_jsonb(c) AS row FROM supplier_contacts c ORDER BY id`;
		const accounts = await tx.$queryRaw<{ row: Bank }[]>`
			SELECT to_jsonb(b) || jsonb_build_object('confirmed', EXISTS (
				SELECT FROM activity_logs a WHERE a.entity_id=b.id AND a.metadata->>'sourceSystem'='FumaCRM8'
			)) AS row FROM supplier_bank_accounts b ORDER BY b.id`;
		const products = await tx.$queryRaw<{ row: Link }[]>`
			SELECT to_jsonb(l) || jsonb_build_object('product_code', p.sku, 'product_model', p.standard_model,
				'product_specification', coalesce(nullif(p.specification, ''), p.specification_en),
				'product_unit', coalesce(nullif(p.sales_unit, ''), p.unit), 'moq', l.moq::text) AS row
			FROM supplier_products l JOIN products p ON p.id=l.product_id ORDER BY l.id`;
		const prices = await tx.$queryRaw<{ row: Price }[]>`
			SELECT to_jsonb(q) || jsonb_build_object('unit_price', q.unit_price::text, 'moq', q.moq::text,
				'confirmed', EXISTS (SELECT FROM activity_logs a WHERE a.entity_id=q.id AND a.metadata->>'sourceSystem'='FumaCRM8')) AS row
			FROM supplier_product_prices q ORDER BY q.id`;
		const documents = await tx.$queryRaw<{ row: Document }[]>`
			SELECT to_jsonb(d) || jsonb_build_object('file_size', d.file_size::text) AS row
			FROM documents d WHERE d.supplier_id IS NOT NULL ORDER BY d.id`;
		return { suppliers, contacts, accounts, products, prices, documents };
	});
}

async function stageDocument(
	root: string,
	document: { storageKey: string; bytes: Buffer; sha256: string },
) {
	const stored = await writeCustomerDocument(
		root,
		document.bytes,
		document.bytes.length,
	);
	const canonicalRoot = await realpath(root);
	const temporary = customerDocumentStoragePath(
		canonicalRoot,
		stored.storageKey,
	);
	try {
		const destination = customerDocumentStoragePath(
			canonicalRoot,
			document.storageKey,
		);
		try {
			await link(temporary, destination);
		} catch (error) {
			if (
				!error ||
				typeof error !== "object" ||
				!("code" in error) ||
				error.code !== "EEXIST"
			)
				throw error;
			const existing = await readCustomerDocument(
				root,
				document.storageKey,
				document.bytes.length,
			);
			if (digest(existing) !== document.sha256)
				throw new ImportError("附件键与现存文件内容冲突");
		}
	} finally {
		await unlink(temporary);
	}
}

async function run() {
	const targetUrl = new URL(process.env.DATABASE_URL ?? "");
	const production =
		values.target === "crm_pangoo_dealb_20261110" && targetUrl.port === "55440";
	const preview =
		values.target === "crm_pangoo_fumeng_20261121" &&
		targetUrl.port === "55442";
	if (
		!values.target ||
		targetUrl.pathname !== `/${values.target}` ||
		targetUrl.hostname !== "127.0.0.1" ||
		(!preview && !production)
	)
		throw new ImportError("请选择已知的本机 Pangoo 库作为显式导入目标");
	const sourceUrl = new URL(targetUrl);
	if (production) {
		const password = readFileSync(0, "utf8").trim();
		if (!/^[a-f0-9]{64}$/.test(password))
			throw new ImportError("需要本机快照服务凭据");
		sourceUrl.port = "55442";
		sourceUrl.username = "postgres";
		sourceUrl.password = password;
	}
	sourceUrl.pathname = `/${sourceName}`;
	sourceUrl.searchParams.set("options", "-c default_transaction_read_only=on");
	const integrity = z
		.object({ sha256: sha, beforeAfterEqual: z.literal(true) })
		.parse(
			JSON.parse(
				await readFile(join(stage, "M0", "cloud-capture.json"), "utf8"),
			),
		);
	if (
		digest(
			await readFile(join(stage, "snapshot", "fumeng-cloud-20261121.dump")),
		) !== integrity.sha256
	)
		throw new ImportError("快照归档校验失败");
	const lineage = lineageSchema.parse(
		JSON.parse(await readFile(join(stage, "M1", "lineage.json"), "utf8")),
	);
	const verifiedSuppliers = new Map(
		lineage.suppliers.map((row) => [row.id, row.result]),
	);
	const productBindingData = await readFile(
		join(stage, "M1", "verified-product-bindings.json"),
		"utf8",
	).catch((error: NodeJS.ErrnoException) => {
		if (error.code === "ENOENT") return "{}";
		throw error;
	});
	const verifiedProductBindings = productBindingsSchema.parse(
		JSON.parse(productBindingData),
	);
	const fileEvidence = new Map(
		fileSchema
			.parse(
				JSON.parse(
					await readFile(join(stage, "M0", "attachments.json"), "utf8"),
				),
			)
			.map((row) => [row.documentId, row]),
	);
	const source = new PrismaClient({
		adapter: new PrismaPg({ connectionString: sourceUrl.href }),
	});
	const target = new PrismaClient({
		adapter: new PrismaPg({ connectionString: targetUrl.href }),
	});
	try {
		const data = await readSnapshot(source);
		const storage = customerDocumentStorageRoot();
		if (!storage && values.apply)
			throw new ImportError("供应商附件私有存储尚未配置");
		const [
			current,
			boundContacts,
			boundBank,
			defaultBanks,
			boundLinks,
			boundPrices,
			boundDocs,
			targets,
		] = await Promise.all([
			target.supplier.findMany({
				select: { id: true, normalizedCode: true, legacySourceId: true },
			}),
			target.supplierContact.findMany({
				where: { legacySource: "FUMENG" },
				select: { legacySourceId: true },
			}),
			target.supplierBankAccount.findMany({
				where: { legacySource: "FUMENG" },
				select: { legacySourceId: true },
			}),
			target.supplierBankAccount.findMany({
				where: { isDefault: true, crmDeletedAt: null },
				select: { supplierId: true },
			}),
			target.supplierProduct.findMany({
				where: { legacySource: "FUMENG" },
				select: { legacySourceId: true, id: true },
			}),
			target.supplierProductPrice.findMany({
				where: { legacySource: "FUMENG" },
				select: { legacySourceId: true },
			}),
			target.supplierDocument.findMany({
				where: { legacySource: "FUMENG" },
				select: { legacySourceId: true },
			}),
			target.productCatalogEntry.findMany({
				where: { organizationId: "workspace" },
				select: { id: true, normalizedCode: true, model: true },
			}),
		]);
		const existingIds = (rows: { legacySourceId: Text }[]) =>
			new Set(rows.map((row) => row.legacySourceId));
		const codes = new Map(current.map((row) => [row.normalizedCode, row]));
		const supplied = new Map(
			current.flatMap((row) =>
				row.legacySourceId ? [[row.legacySourceId, row.id] as const] : [],
			),
		);
		const suppliers: Prisma.SupplierCreateManyInput[] = [];
		const contacts: Prisma.SupplierContactCreateManyInput[] = [];
		const accounts: Prisma.SupplierBankAccountCreateManyInput[] = [];
		const products: Prisma.SupplierProductCreateManyInput[] = [];
		const prices: Prisma.SupplierProductPriceCreateManyInput[] = [];
		const documents: {
			row: Prisma.SupplierDocumentCreateManyInput;
			bytes: Buffer;
			storageKey: string;
			sha256: string;
		}[] = [];
		const skipped: { group: Group; sourceRef: string; reason: string }[] = [];
		const ignore = (group: Group, id: string, reason: string) =>
			skipped.push({
				group,
				sourceRef: digest(Buffer.from(id)).slice(0, 12),
				reason,
			});
		const bound = {
			contacts: existingIds(boundContacts),
			accounts: existingIds(boundBank),
			prices: existingIds(boundPrices),
			documents: existingIds(boundDocs),
		};
		const knownQuotes = new Set(
			data.prices
				.filter(({ row }) => row.confirmed && !row.deleted_at)
				.map(({ row }) => row.supplier_product_id),
		);
		const linked = new Map(
			boundLinks.flatMap((row) =>
				row.legacySourceId ? [[row.legacySourceId, row.id] as const] : [],
			),
		);
		for (const { row } of data.suppliers) {
			const status = verifiedSuppliers.get(row.id);
			const normalizedCode = canonicalCode(row.supplier_code);
			if (row.deleted_at || status !== "export-number-and-name") {
				ignore(
					"suppliers",
					row.id,
					row.deleted_at ? "soft-deleted" : (status ?? "unknown-origin"),
				);
				continue;
			}
			if (supplied.has(row.id)) {
				ignore("suppliers", row.id, "already-imported");
				continue;
			}
			if (
				!normalizedCode ||
				!row.company_name.trim() ||
				codes.has(normalizedCode)
			) {
				ignore("suppliers", row.id, "code-or-name-conflict");
				continue;
			}
			const id = identity("suppliers", row.id);
			codes.set(normalizedCode, { id, normalizedCode, legacySourceId: row.id });
			supplied.set(row.id, id);
			suppliers.push({
				id,
				...origin(row.id),
				...timestamps(row),
				legacyData: row,
				code: row.supplier_code,
				normalizedCode,
				name: row.company_name,
				shortName: row.short_name,
				legalName: row.legal_name,
				countryCode: row.country_code,
				province: row.province,
				city: row.city,
				address: row.address,
				website: row.website,
				email: row.email,
				phone: row.phone,
				whatsapp: row.whatsapp,
				status: row.status,
				defaultCurrency: row.default_currency,
				paymentTerms: row.payment_terms,
				paymentNetDays: row.payment_net_days,
				incoterm: row.incoterm,
				productScope: row.product_scope,
				notes: row.internal_summary,
			});
		}
		for (const { row } of data.contacts) {
			const supplierId = supplied.get(row.supplier_id);
			if (bound.contacts.has(row.id)) {
				ignore("contacts", row.id, "already-imported");
				continue;
			}
			if (!supplierId || row.deleted_at || row.legacy_fid === null) {
				ignore(
					"contacts",
					row.id,
					!supplierId
						? "supplier-without-lineage"
						: row.deleted_at
							? "soft-deleted"
							: "unverified-contact-lineage",
				);
				continue;
			}
			contacts.push({
				id: identity("contacts", row.id),
				supplierId,
				...origin(row.id),
				...timestamps(row),
				legacyData: row,
				name: row.name,
				position: row.position,
				department: row.department,
				email: row.email,
				phone: row.phone,
				mobile: row.mobile,
				whatsapp: row.whatsapp,
				fax: row.fax,
				isPrimary: row.is_primary,
				notes: row.notes,
			});
		}
		const hasDefault = new Set(defaultBanks.map((row) => row.supplierId));
		for (const { row } of data.accounts) {
			const supplierId = supplied.get(row.supplier_id);
			if (bound.accounts.has(row.id)) {
				ignore("accounts", row.id, "already-imported");
				continue;
			}
			if (!supplierId || row.deleted_at || !row.confirmed) {
				ignore(
					"accounts",
					row.id,
					!supplierId
						? "supplier-without-lineage"
						: row.deleted_at
							? "soft-deleted"
							: "unverified-account-lineage",
				);
				continue;
			}
			const isDefault = Boolean(row.is_default && !hasDefault.has(supplierId));
			if (isDefault) hasDefault.add(supplierId);
			accounts.push({
				id: identity("accounts", row.id),
				supplierId,
				...origin(row.id),
				...timestamps(row),
				number: row.account_no,
				bankName: row.bank_name,
				bankNameEn: row.bank_name_en,
				bankAddress: row.bank_address,
				bankPhone: row.bank_phone,
				swiftCode: row.swift_code,
				isDefault,
				notes: row.notes,
			});
		}
		for (const { row } of data.products) {
			const supplierId = supplied.get(row.supplier_id);
			const candidates = targets.filter(
				(target) =>
					canonicalCode(target.normalizedCode) ===
					canonicalCode(row.product_code),
			);
			const catalog = candidates.length === 1 ? candidates[0] : null;
			const proof = verifiedProductBindings[row.product_id];
			if (linked.has(row.id)) {
				ignore("products", row.id, "already-imported");
				continue;
			}
			if (
				!supplierId ||
				row.deleted_at ||
				!catalog ||
				!row.product_model ||
				canonicalCode(catalog.model) !== canonicalCode(row.product_model) ||
				!proof ||
				proof.targetProductId !== catalog.id ||
				!row.product_specification ||
				canonicalCode(proof.sourceSpecification) !==
					canonicalCode(row.product_specification) ||
				!row.product_unit ||
				canonicalCode(proof.sourceUnit) !== canonicalCode(row.product_unit) ||
				!knownQuotes.has(row.id)
			) {
				ignore(
					"products",
					row.id,
					!supplierId
						? "supplier-without-lineage"
						: row.deleted_at
							? "soft-deleted"
							: !knownQuotes.has(row.id)
								? "unverified-quote-lineage"
								: "product-mapping-required",
				);
				continue;
			}
			const id = identity("products", row.id);
			linked.set(row.id, id);
			products.push({
				id,
				supplierId,
				productId: catalog.id,
				...origin(row.id),
				...timestamps(row),
				supplierSku: row.supplier_sku,
				supplierProductName: row.supplier_product_name,
				moq: row.moq,
				moqUnit: row.moq_unit,
				leadTimeDays: row.lead_time_days,
				notes: row.notes,
			});
		}
		for (const { row } of data.prices) {
			const supplierProductId = linked.get(row.supplier_product_id);
			if (bound.prices.has(row.id)) {
				ignore("prices", row.id, "already-imported");
				continue;
			}
			if (!supplierProductId || row.deleted_at || !row.confirmed) {
				ignore(
					"prices",
					row.id,
					row.deleted_at
						? "soft-deleted"
						: !row.confirmed
							? "unverified-quote-lineage"
							: "product-mapping-required",
				);
				continue;
			}
			prices.push({
				id: identity("prices", row.id),
				supplierProductId,
				...origin(row.id),
				createdAt: new Date(row.created_at),
				currency: row.currency,
				unitPrice: row.unit_price,
				priceUnit: row.price_unit,
				moq: row.moq,
				incoterm: row.incoterm,
				quoteDate: new Date(row.quote_date),
				validUntil: row.valid_until ? new Date(row.valid_until) : null,
				notes: row.notes,
			});
		}
		for (const { row } of data.documents) {
			const supplierId = supplied.get(row.supplier_id);
			const evidence = fileEvidence.get(row.id);
			if (bound.documents.has(row.id)) {
				ignore("documents", row.id, "already-imported");
				continue;
			}
			if (
				!supplierId ||
				row.deleted_at ||
				!evidence?.history ||
				!evidence.sha256 ||
				!["zip", "backup", "verified-cache", "cloud-verified"].includes(
					evidence.result,
				)
			) {
				ignore(
					"documents",
					row.id,
					!supplierId
						? "supplier-without-lineage"
						: row.deleted_at
							? "soft-deleted"
							: "unverified-file",
				);
				continue;
			}
			const bytes = await readFile(
				join(stage, "snapshot", "attachments", evidence.sha256),
			);
			if (
				bytes.length === 0 ||
				BigInt(bytes.length) !== BigInt(row.file_size) ||
				digest(bytes) !== evidence.sha256
			)
				throw new ImportError("拟导入附件的内容校验失败");
			const storageKey = documentKey(row.id);
			documents.push({
				bytes,
				storageKey,
				sha256: evidence.sha256,
				row: {
					id: identity("documents", row.id),
					supplierId,
					...origin(row.id),
					storageKey,
					sha256: evidence.sha256,
					title: row.title || row.file_name,
					name: row.file_name,
					byteSize: BigInt(row.file_size),
					documentType: row.document_type,
					mimeType: row.mime_type,
					createdAt: new Date(row.created_at),
				},
			});
		}
		const planned = {
			suppliers: suppliers.length,
			contacts: contacts.length,
			accounts: accounts.length,
			products: products.length,
			prices: prices.length,
			documents: documents.length,
		};
		if (production && (planned.accounts || planned.products || planned.prices))
			throw new ImportError("正式 M2 导入范围只含已核实的供应商、联系人和附件");
		const read = {
			suppliers: data.suppliers.length,
			contacts: data.contacts.length,
			accounts: data.accounts.length,
			products: data.products.length,
			prices: data.prices.length,
			documents: data.documents.length,
		};
		const written = Object.fromEntries(
			Object.keys(planned).map((key) => [key, 0]),
		);
		if (values.apply && Object.values(planned).some(Boolean)) {
			if (storage)
				for (const row of documents) await stageDocument(storage, row);
			await target.$transaction(
				async (tx) => {
					if (suppliers.length)
						written.suppliers = (
							await tx.supplier.createMany({ data: suppliers })
						).count;
					if (contacts.length)
						written.contacts = (
							await tx.supplierContact.createMany({ data: contacts })
						).count;
					if (accounts.length)
						written.accounts = (
							await tx.supplierBankAccount.createMany({ data: accounts })
						).count;
					if (products.length)
						written.products = (
							await tx.supplierProduct.createMany({ data: products })
						).count;
					if (prices.length)
						written.prices = (
							await tx.supplierProductPrice.createMany({ data: prices })
						).count;
					if (documents.length)
						written.documents = (
							await tx.supplierDocument.createMany({
								data: documents.map(({ row }) => row),
							})
						).count;
				},
				{
					isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
					timeout: 30_000,
				},
			);
		}
		const report = {
			mode: values.apply ? "apply" : "dry-run",
			target: values.target,
			snapshotSha256: integrity.sha256,
			read,
			planned,
			written,
			updated: 0,
			skipped,
		};
		if (values.report)
			await writeFile(values.report, `${JSON.stringify(report, null, 2)}\n`, {
				flag: "wx",
			});
		process.stdout.write(
			`${JSON.stringify({ ...report, skipped: skipped.length })}\n`,
		);
	} finally {
		await Promise.all([source.$disconnect(), target.$disconnect()]);
	}
}

run().catch((error: unknown) => {
	if (error instanceof ImportError) process.stderr.write(`${error.message}\n`);
	else if (error instanceof z.ZodError)
		process.stderr.write(
			`来源证据格式有误（${error.issues
				.slice(0, 5)
				.map((issue) => issue.path.join("."))
				.join(", ")}）\n`,
		);
	else if (
		error &&
		typeof error === "object" &&
		"code" in error &&
		typeof error.code === "string" &&
		/^[A-Z0-9_]+$/.test(error.code)
	)
		process.stderr.write(`导入失败（${error.code}）\n`);
	else
		process.stderr.write(
			`导入失败（${error instanceof Error ? error.name : "未知错误"}）\n`,
		);
	process.exitCode = 1;
});
