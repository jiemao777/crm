import { useRef, useState, type PointerEvent } from "react";
import type {
	ObjectBox,
	PdfEditElement,
	PdfSourceObject,
} from "@crm/db/pdf-tools-contracts";
import { isPdfRemoval } from "@crm/db/pdf-tools-contracts";
import { PdfFieldFrame } from "@crm/ui/components/pdf-field-frame";
import {
	RedactionOutline,
	RedactionSurface,
} from "@crm/ui/components/pdf-page-grid";
import { useLanguage } from "@/lib/i18n";
import { clamp, type Size } from "./geometry";
import {
	displayBox,
	objectsInMarquee,
	sortSourceObjects,
} from "./source-objects";

type Drag = {
	id: string;
	start: { x: number; y: number };
	mode: "box" | "move" | "resize";
	pointer: number;
	additive: boolean;
};
export function SourceObjectLayer({
	objects,
	selected,
	elements,
	overlays,
	scale,
	size,
	disabled,
	onSelect,
	onDeleted,
	onMove,
	onEdit,
}: {
	objects: PdfSourceObject[];
	selected: string[];
	elements: PdfEditElement[];
	overlays: PdfEditElement[];
	scale: number;
	size: Size;
	disabled: boolean;
	onDeleted?: (id: string) => void;
	onSelect: (ids: string[], additive: boolean) => void;
	onMove: (o: PdfSourceObject, dest: ObjectBox) => void;
	onEdit: (o: PdfSourceObject, click?: { x: number; y: number }) => void;
}) {
	const { t } = useLanguage();
	const drag = useRef<Drag | null>(null);
	const [preview, setPreview] = useState<ObjectBox>();
	function point(e: PointerEvent<HTMLDivElement>) {
		const b = e.currentTarget.getBoundingClientRect();
		return { x: (e.clientX - b.left) / scale, y: (e.clientY - b.top) / scale };
	}
	function update(e: PointerEvent<HTMLDivElement>, finish: boolean) {
		const g = drag.current;
		if (!g || g.pointer !== e.pointerId || disabled) return;
		const p = point(e),
			dx = p.x - g.start.x,
			dy = p.y - g.start.y;
		const o = objects.find((o) => o.id === g.id),
			box = o && displayBox(o, elements);
		let next: ObjectBox;
		if (g.mode === "move" && box)
			next = {
				...box,
				x: clamp(box.x + dx, 0, Math.max(0, size.width - box.width)),
				y: clamp(box.y + dy, 0, Math.max(0, size.height - box.height)),
			};
		else if (g.mode === "resize" && box)
			next = {
				...box,
				width: clamp(box.width + dx, 1, size.width - box.x),
				height: clamp(box.height + dy, 1, size.height - box.y),
			};
		else
			next = {
				x: Math.min(g.start.x, p.x),
				y: Math.min(g.start.y, p.y),
				width: Math.abs(dx),
				height: Math.abs(dy),
			};
		const distance = Math.hypot(dx, dy) * scale;
		const moved = distance > 5;
		if (!finish) {
			if (moved) setPreview(next);
			return;
		}
		drag.current = null;
		setPreview(undefined);
		if (!moved) {
			const hit = elements
				.filter(isPdfRemoval)
				.filter(
					(e) =>
						p.x >= e.x &&
						p.x <= e.x + e.width &&
						p.y >= e.y &&
						p.y <= e.y + e.height,
				)
				.sort((a, b) => a.width * a.height - b.width * b.height)[0];
			if (
				onDeleted &&
				hit &&
				!g.additive &&
				(!box || hit.width * hit.height < box.width * box.height)
			)
				onDeleted(hit.id);
			else onSelect(o ? [o.id] : [], g.additive);
		} else if (g.mode === "box") {
			const matched = objectsInMarquee(
				objects,
				overlays,
				elements,
				next,
				size,
				scale,
			);
			onSelect(
				matched.length === 0 && o && distance < 10 ? [o.id] : matched,
				g.additive,
			);
		} else if (o) onMove(o, next);
	}
	return (
		<RedactionSurface
			onClick={(e) => e.stopPropagation()}
			onPointerDown={(e) => {
				if (disabled || e.button !== 0) return;
				const target = (e.target as HTMLElement).closest<HTMLElement>(
					"[data-object]",
				);
				const id = target?.dataset.object ?? "",
					o = objects.find((o) => o.id === id),
					additive = e.shiftKey || e.ctrlKey || e.metaKey;
				drag.current = {
					pointer: e.pointerId,
					start: point(e),
					id,
					additive,
					mode:
						!additive &&
						o?.kind === "image" &&
						o.deletable &&
						selected.includes(id)
							? target?.dataset.resize
								? "resize"
								: "move"
							: "box",
				};
				(target ?? e.currentTarget).setPointerCapture?.(e.pointerId);
			}}
			onPointerMove={(e) => update(e, false)}
			onPointerUp={(e) => update(e, true)}
			onPointerCancel={() => {
				drag.current = null;
				setPreview(undefined);
			}}
		>
			{sortSourceObjects(objects, elements).map((o) => {
				const box = displayBox(o, elements),
					chosen = selected.includes(o.id);
				const label = t(
					o.kind === "image"
						? "pdfEditor.originalImage"
						: o.kind === "text"
							? "pdfEditor.originalText"
							: o.regionType === "stamp"
								? "pdfEditor.scanStamp"
								: o.regionType === "graphic"
									? "pdfEditor.scanGraphic"
									: "pdfEditor.scanLine",
				);
				return (
					<PdfFieldFrame
						key={o.id}
						data-object={o.id}
						objectFrame
						box={box}
						disabled={disabled}
						aria-label={label + (o.kind === "text" ? " · " + o.text : "")}
						aria-pressed={chosen}
						title={o.kind === "text" ? o.text : label}
						onClick={(e) => {
							if (e.detail === 0)
								onSelect([o.id], e.shiftKey || e.ctrlKey || e.metaKey);
						}}
						onDoubleClick={(event) => {
							if (
								(o.kind === "text" ||
									(o.kind === "scan" &&
										(!o.regionType || o.regionType === "line"))) &&
								o.deletable
							)
								onEdit(o, { x: event.clientX, y: event.clientY });
						}}
					/>
				);
			})}
			{objects
				.filter(
					(o) => o.kind === "image" && selected.includes(o.id) && o.deletable,
				)
				.map((o) => {
					const b = displayBox(o, elements);
					return (
						<PdfFieldFrame
							key={o.id}
							data-object={o.id}
							data-resize="true"
							resizeHandle
							box={{
								x: b.x + b.width - 12,
								y: b.y + b.height - 12,
								width: 12,
								height: 12,
							}}
							aria-label={t("pdfEditor.resizeImage")}
						>
							↘
						</PdfFieldFrame>
					);
				})}
			{preview && <RedactionOutline {...preview} />}
		</RedactionSurface>
	);
}
