import type { PdfEditElement } from "@crm/db/pdf-tools-contracts";
import { PdfFieldFrame } from "@crm/ui/components/pdf-field-frame";
import { useEffect, useRef } from "react";
import { useLanguage } from "@/lib/i18n";
import { widgetPreview } from "./pdf-field-state";
import type { FormField, FormValues, PageImage } from "./phase-four-client";

export function ImageFrames({
	images,
	elements,
	busy,
	onPick,
}: {
	images: PageImage[];
	elements: PdfEditElement[];
	busy: boolean;
	onPick: (image: PageImage) => void;
}) {
	const { t } = useLanguage();
	const markedIds = new Set(
		elements.filter((e) => e.kind === "removeImage").map((e) => e.imageId),
	);
	return images
		.map((image, i) => ({ image, number: i + 1 }))
		.sort(
			(a, b) => b.image.width * b.image.height - a.image.width * a.image.height,
		)
		.map(({ image, number }) => {
			const marked = markedIds.has(image.imageId);
			const reason = t(
				image.reason === "inline" ? "pdfEditor.inline" : "pdfEditor.shared",
			);
			const label = [
				t("pdfEditor.imageNumber", { n: number }),
				marked
					? t("pdfEditor.marked")
					: !image.deletable
						? t("pdfEditor.unavailable")
						: "",
			]
				.filter(Boolean)
				.join(" · ");
			return (
				<PdfFieldFrame
					key={image.imageId}
					box={image}
					marked={marked}
					aria-pressed={marked}
					disabled={busy}
					title={!image.deletable ? reason : label}
					aria-label={!image.deletable ? label + " · " + reason : label}
					onClick={(e) => {
						e.stopPropagation();
						onPick(image);
					}}
				>
					{label}
				</PdfFieldFrame>
			);
		});
}

export function FormFrames({
	interactive,
	fields,
	values,
	page,
	selected,
	busy,
	onChoose,
}: {
	interactive: boolean;
	fields: FormField[];
	values: FormValues;
	page: number;
	selected: string | null;
	busy: boolean;
	onChoose: (field: FormField) => void;
}) {
	const { t } = useLanguage();
	const active = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [selected, page]);
	return fields.flatMap((field) =>
		field.widgets
			.filter(
				(w) =>
					w.page === page && (interactive || Object.hasOwn(values, field.name)),
			)
			.map((box, i) => {
				const chosen = selected === field.name;
				return (
					<PdfFieldFrame
						key={JSON.stringify([field.name, i])}
						box={box}
						passive={!interactive}
						preview={widgetPreview(field, values, box.option)}
						centered={field.type === "radio" || field.type === "checkbox"}
						aria-label={field.name}
						aria-pressed={chosen}
						ref={interactive && chosen && i === 0 ? active : undefined}
						disabled={busy}
						onClick={(e) => {
							e.stopPropagation();
							onChoose(field);
						}}
					>
						{chosen
							? t("pdfEditor.currentField", { name: field.name })
							: field.name}
					</PdfFieldFrame>
				);
			}),
	);
}
