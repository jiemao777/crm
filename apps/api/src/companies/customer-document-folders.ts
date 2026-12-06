import type { Prisma } from "@crm/db";
import { customerDocumentName } from "./customer-documents.contracts";

export function customerDocumentRelativePath(raw: string): string[] {
	if (
		typeof raw !== "string" ||
		raw.length > 4096 ||
		raw.includes("\\") ||
		raw.startsWith("/")
	)
		throw new Error("Invalid document relative path");
	const segments = raw.split("/");
	if (
		segments.length < 2 ||
		segments.length > 32 ||
		/^[a-z]:/i.test(segments[0] ?? "")
	)
		throw new Error("Invalid document folder path");
	for (const segment of segments) {
		const parsed = customerDocumentName.safeParse(segment);
		if (!parsed.success || parsed.data !== segment)
			throw new Error("Invalid document path segment");
	}
	return segments;
}

export async function persistCustomerDocumentFolders(
	tx: Pick<Prisma.TransactionClient, "customerDocumentFolder">,
	companyId: string,
	paths: string[],
	baseFolderId: string | null = null,
) {
	const manifest = customerDocumentFolderManifest(paths);
	if (!companyId || companyId.length > 100 || companyId.trim() !== companyId)
		throw new Error("Invalid document customer");
	if (baseFolderId !== null) {
		if (
			!baseFolderId ||
			baseFolderId.length > 100 ||
			baseFolderId.trim() !== baseFolderId
		)
			throw new Error("Invalid base document folder");
		const base = await tx.customerDocumentFolder.findFirst({
			where: { id: baseFolderId, companyId },
			select: { id: true },
		});
		if (!base)
			throw new Error("Base document folder does not belong to customer");
	}
	const ids = new Map<string, string>();
	for (const path of manifest.folders) {
		const segments = path.split("/");
		const parentPath = segments.slice(0, -1).join("/");
		const parentId = parentPath ? ids.get(parentPath) : baseFolderId;
		if (parentId === undefined)
			throw new Error("Document folder parent is missing");
		const name = path.slice(path.lastIndexOf("/") + 1);
		const existing = await tx.customerDocumentFolder.findFirst({
			where: { companyId, parentId, name },
			select: { id: true },
		});
		const folder =
			existing ??
			(await tx.customerDocumentFolder.create({
				data: { companyId, parentId, name },
				select: { id: true },
			}));
		ids.set(path, folder.id);
	}
	return manifest.files.map((file) => {
		const folderId = ids.get(file.parentPath);
		if (!folderId) throw new Error("Document folder mapping is missing");
		return { ...file, folderId };
	});
}

export function customerDocumentFolderManifest(paths: string[]) {
	if (!paths.length || paths.length > 200)
		throw new Error("Invalid document folder batch");
	const files = paths.map((path) => {
		const segments = customerDocumentRelativePath(path);
		return {
			relativePath: path,
			name: path.slice(path.lastIndexOf("/") + 1),
			parentPath: segments.slice(0, -1).join("/"),
			directories: segments.slice(0, -1),
		};
	});
	const filePaths = new Set(files.map((file) => file.relativePath));
	if (filePaths.size !== files.length)
		throw new Error("Duplicate document paths");
	const folders = new Set<string>();
	for (const file of files) {
		for (let depth = 1; depth <= file.directories.length; depth++) {
			const folder = file.directories.slice(0, depth).join("/");
			if (filePaths.has(folder))
				throw new Error("Document file and folder paths conflict");
			folders.add(folder);
		}
	}
	return {
		files: files.map(({ directories, ...file }) => file),
		folders: [...folders].sort(
			(a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b),
		),
	};
}
