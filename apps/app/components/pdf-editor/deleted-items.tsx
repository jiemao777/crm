import type { PdfRemoval, PdfSourceObject } from "@crm/db/pdf-tools-contracts";
import { Button } from "@crm/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/i18n";

type Props = {
	pages: Map<number, PdfRemoval[]>;
	active?: PdfRemoval;
	onRestore: (id: string) => void;
	sourceKey?: string;
	loadObjects?: (page: number) => Promise<PdfSourceObject[]>;
};

function DeletedPage({
	page,
	edits,
	sourceKey,
	loadObjects,
	onRestore,
}: Pick<Props, "sourceKey" | "loadObjects" | "onRestore"> & {
	page: number;
	edits: PdfRemoval[];
}) {
	const { t } = useLanguage();
	const { data } = useQuery({
		queryKey: ["pdf-objects", sourceKey, page],
		queryFn: () => loadObjects!(page),
		enabled: !!loadObjects && edits.some((e) => e.kind === "removeText"),
		staleTime: Infinity,
	});
	return (
		<li>
			{t("pdfEditor.page", { page: page + 1 })}
			<ul>
				{edits.map((e) => {
					const text =
						e.kind === "removeText" &&
						data?.find((o) => o.kind === "text" && o.blockId === e.blockId);
					const detail =
						text && text.kind === "text"
							? Array.from(text.text.trim()).slice(0, 16).join("")
							: `(${Math.round(e.x)}, ${Math.round(e.y)})`;
					return (
						<li key={e.id}>
							{t(
								e.kind === "removeImage"
									? "pdfEditor.originalImage"
									: e.kind === "eraseRegion"
										? "pdfEditor.scanLine"
										: "pdfEditor.originalText",
							)}{" "}
							· {detail}{" "}
							<Button
								size="sm"
								variant="outline"
								aria-label={t("pdfEditor.restoreItem")}
								onClick={() => onRestore(e.id)}
							>
								{t("pdfEditor.restoreItem")}
							</Button>
						</li>
					);
				})}
			</ul>
		</li>
	);
}

export function DeletedItems({ pages, active, ...props }: Props) {
	const { t } = useLanguage();
	if (!pages.size) return null;
	const groups = [...pages].sort(([a], [b]) => a - b);
	return (
		<section>
			{active && (
				<p role="status">
					{t(
						active.kind === "removeImage"
							? "pdfEditor.removedImageHere"
							: "pdfEditor.removedTextHere",
					)}{" "}
					<Button
						size="sm"
						variant="outline"
						aria-label={t("pdfEditor.restoreItem")}
						onClick={() => props.onRestore(active.id)}
					>
						{t("pdfEditor.restoreItem")}
					</Button>
				</p>
			)}
			<h2>
				{t("pdfEditor.deletedCount", {
					count: groups.reduce((n, [, edits]) => n + edits.length, 0),
				})}
			</h2>
			<ul>
				{groups.map(([page, edits]) => (
					<DeletedPage key={page} page={page} edits={edits} {...props} />
				))}
			</ul>
		</section>
	);
}
