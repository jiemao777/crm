import Document from "@carbon/icons-react/es/Document";
import DocumentPdf from "@carbon/icons-react/es/DocumentPdf";
import Image from "@carbon/icons-react/es/Image";
import Table from "@carbon/icons-react/es/Table";
import Zip from "@carbon/icons-react/es/Zip";
import "./document-file-name.css";

export function documentFileKind(name: string) {
	const extension = name.trim().split(".").at(-1)?.toLowerCase();
	if (!name.includes(".")) return "file";
	if (extension === "pdf") return "pdf";
	if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "heic"].includes(extension ?? "")) return "image";
	if (["xls", "xlsx", "csv", "ods"].includes(extension ?? "")) return "spreadsheet";
	if (["zip", "rar", "7z", "tar", "gz"].includes(extension ?? "")) return "archive";
	if (["doc", "docx", "odt", "rtf", "txt"].includes(extension ?? "")) return "document";
	return "file";
}

const icons = {
	pdf: DocumentPdf,
	image: Image,
	spreadsheet: Table,
	archive: Zip,
	document: Document,
	file: Document,
};

export function DocumentFileName({ name }: { name: string }) {
	const kind = documentFileKind(name);
	const FileIcon = icons[kind];
	return (
		<span title={name} data-slot="document-file-name" className="inline-flex min-w-0 max-w-full items-center gap-2">
			<span data-slot="document-file-icon" data-kind={kind} aria-hidden="true" className="inline-flex size-5 shrink-0 items-center justify-center [&_svg]:size-4">
				<FileIcon />
			</span>
			<span className="min-w-0 break-all">{name}</span>
		</span>
	);
}
