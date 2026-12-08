import { isSourceEdit, type PdfEditElement } from "@crm/db/pdf-tools-contracts";
import {
	RedactionMark,
	RedactionSurface,
	RedactionOutline,
} from "@crm/ui/components/pdf-page-grid";
import { PdfOverlayLabel } from "@crm/ui/components/pdf-field-frame";
import type { PDFPageProxy } from "pdfjs-dist";
import {
	useRef,
	useState,
	type CSSProperties,
	type ReactNode,
	type KeyboardEvent,
	type PointerEvent,
} from "react";
import { useLanguage } from "@/lib/i18n";
import type { Tool } from "./editor-state";
import {
	clamp,
	elementBox,
	type Box,
	screenSize,
	screenToDisplay,
	transformElement,
	type Handle,
	type Point,
	type Size,
} from "./geometry";
import { sealUrl } from "./seal-library";
import { PdfInlineBackground } from "@crm/ui/components/pdf-inline-text";
import { InlineValue } from "./inline-text";
import { PageCanvas } from "./pdf-pages";

type Grip = Exclude<Handle, "move">;
type Gesture = {
	element: PdfEditElement;
	handle: Handle;
	origin: Point;
	pointer: number;
};

export function arrowDelta(
	event: Pick<KeyboardEvent, "key" | "shiftKey">,
): Point | null {
	const step = event.shiftKey ? 10 : 1;
	switch (event.key) {
		case "ArrowLeft":
			return { x: -step, y: 0 };
		case "ArrowRight":
			return { x: step, y: 0 };
		case "ArrowUp":
			return { x: 0, y: -step };
		case "ArrowDown":
			return { x: 0, y: step };
		default:
			return null;
	}
}

function Content({ element }: { element: PdfEditElement }) {
	const { t } = useLanguage();
	switch (element.kind) {
		case "redact":
			return (
				<RedactionMark color={element.color} label={t("pdfEditor.redact")} />
			);
		case "text":
			if (element.replaces && element.baseline)
				return <InlineValue element={element} />;
			return (
				<span
					className="block whitespace-pre"
					style={{
						fontSize: element.fontSize,
						lineHeight: element.lineHeight,
						color: element.color,
						textAlign: element.align,
						...(element.baseline && {
							position: "absolute",
							left: element.baseline.x,
							top: element.baseline.y,
							transformOrigin: "left top",
							transform:
								"rotate(" + element.baseline.angle + "deg) translateY(-1em)",
						}),
					}}
				>
					{element.text}
				</span>
			);
		case "seal":
			return (
				<img
					src={sealUrl(element.sealId)}
					alt={t("pdfEditor.seal")}
					draggable={false}
					width={element.width}
					height={element.height}
					style={{
						width: element.width,
						height: element.height,
						opacity: element.opacity,
						transform: `rotate(${element.rotation}deg)`,
					}}
				/>
			);
		case "image":
			return (
				<img
					src={element.dataUrl}
					alt=""
					draggable={false}
					className="block size-full"
				/>
			);
		case "highlight":
		case "whiteout":
			return (
				<span
					className="block size-full"
					style={{
						backgroundColor: element.color,
						opacity: element.kind === "highlight" ? element.opacity : 1,
					}}
				/>
			);
		case "rectangle":
			return (
				<span
					className="block size-full"
					style={{ border: `${element.strokeWidth}px solid ${element.color}` }}
				/>
			);
		case "check":
		case "cross": {
			const { width, height } = element;
			const path =
				element.kind === "check"
					? `M ${width * 0.12} ${height * 0.5} L ${width * 0.4} ${height * 0.8} L ${width * 0.9} ${height * 0.15}`
					: `M ${width * 0.12} ${height * 0.12} L ${width * 0.88} ${height * 0.88} M ${width * 0.88} ${height * 0.12} L ${width * 0.12} ${height * 0.88}`;
			return (
				<svg width={width} height={height} aria-hidden="true">
					<path
						d={path}
						fill="none"
						stroke={element.color}
						strokeWidth={element.strokeWidth}
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
				</svg>
			);
		}
		case "line": {
			const b = elementBox(element);
			const ends = {
				x1: element.x1 - b.x,
				y1: element.y1 - b.y,
				x2: element.x2 - b.x,
				y2: element.y2 - b.y,
			};
			return (
				<svg
					width={Math.max(1, b.width)}
					height={Math.max(1, b.height)}
					overflow="visible"
					aria-hidden="true"
				>
					<line
						{...ends}
						stroke={element.color}
						strokeWidth={element.strokeWidth}
					/>
					<line
						{...ends}
						stroke="transparent"
						strokeWidth={Math.max(element.strokeWidth, 12)}
						pointerEvents="stroke"
					/>
				</svg>
			);
		}
	}
}

function grips(element: PdfEditElement): [Grip, number, number][] {
	if (element.kind === "line")
		return [
			["start", element.x1, element.y1],
			["end", element.x2, element.y2],
		];
	const { x, y, width, height } = element;
	return [
		["nw", x, y],
		["ne", x + width, y],
		["sw", x, y + height],
		["se", x + width, y + height],
	];
}

export function EditLayer({
	inline,
	previewUrl,
	page,
	size,
	scale,
	elements,
	selected,
	tool,
	disabled,
	onSelect,
	onToggle,
	selectionIds,
	onPlace,
	onReplace,
	onEditText,
	children,
}: {
	children?: ReactNode;
	inline?: ReactNode;
	previewUrl?: string;
	page: PDFPageProxy;
	size: Size;
	scale: number;
	elements: PdfEditElement[];
	selected: string | null;
	tool: Tool;
	disabled: boolean;
	selectionIds: string[];
	onToggle: (id: string) => void;
	onSelect: (id: string | null) => void;
	onPlace: (point: Point, bounds?: Size) => void;
	onReplace: (element: PdfEditElement) => void;
	onEditText: (id: string, click?: Point) => void;
}) {
	const { t } = useLanguage();
	const surface = useRef<HTMLDivElement>(null);
	const gesture = useRef<Gesture | null>(null);
	const [preview, setPreview] = useState<PdfEditElement | null>(null);
	const [drawing, setDrawing] = useState<Box | null>(null);
	const start = useRef<{ point: Point; pointer: number } | null>(null);
	const skipClick = useRef(false);
	const ordered = [
		...elements.filter((el) => el.kind === "redact"),
		...elements.filter((el) => el.kind !== "redact" && !isSourceEdit(el)),
	];
	const displayed = ordered.map((el) => (preview?.id === el.id ? preview : el));
	const active = displayed.find((el) => el.id === selected);
	const screen = screenSize(size, scale);
	const pageLabel = t("pdfEditor.page", { page: page.pageNumber });
	function point(clientX: number, clientY: number) {
		const bounds = surface.current!.getBoundingClientRect();
		return screenToDisplay(
			{ x: clientX, y: clientY },
			{ x: bounds.left, y: bounds.top },
			scale,
		);
	}
	function drawnBox(event: PointerEvent) {
		const origin = start.current;
		if (!origin || origin.pointer !== event.pointerId) return null;
		const cursor = point(event.clientX, event.clientY);
		const x = clamp(cursor.x, 0, size.width),
			y = clamp(cursor.y, 0, size.height);
		return {
			x: Math.min(origin.point.x, x),
			y: Math.min(origin.point.y, y),
			width: Math.abs(x - origin.point.x),
			height: Math.abs(y - origin.point.y),
		};
	}
	function begin(
		event: PointerEvent<HTMLElement>,
		element: PdfEditElement,
		handle: Handle,
	) {
		if (disabled || tool !== "select" || event.button !== 0 || gesture.current)
			return;
		event.stopPropagation();
		if (event.shiftKey || event.ctrlKey || event.metaKey) {
			onToggle(element.id);
			return;
		}
		event.currentTarget.focus({ preventScroll: true });
		event.currentTarget.setPointerCapture(event.pointerId);
		onSelect(element.id);
		gesture.current = {
			element,
			handle,
			origin: point(event.clientX, event.clientY),
			pointer: event.pointerId,
		};
	}
	function update(event: PointerEvent, finish: boolean) {
		const drag = gesture.current;
		if (!drag || drag.pointer !== event.pointerId) return;
		const cursor = point(event.clientX, event.clientY);
		const delta = { x: cursor.x - drag.origin.x, y: cursor.y - drag.origin.y };
		const next = transformElement(drag.element, drag.handle, delta, size);
		if (!finish) {
			setPreview(next);
			return;
		}
		gesture.current = null;
		setPreview(null);
		if (!disabled && (delta.x || delta.y)) onReplace(next);
	}
	return (
		<div
			ref={surface}
			className="relative mx-auto shrink-0 overflow-hidden bg-white"
			style={screen}
			tabIndex={0}
			aria-label={pageLabel}
			onPointerDownCapture={() => {
				skipClick.current = false;
			}}
			onPointerMove={(e) => update(e, false)}
			onPointerUp={(e) => update(e, true)}
			onLostPointerCapture={() => {
				gesture.current = null;
				setPreview(null);
			}}
			onClick={(event) => {
				if (disabled || skipClick.current) return;
				if (tool === "select") onSelect(null);
				else onPlace(point(event.clientX, event.clientY));
			}}
			onKeyDown={(event) => {
				if (
					event.target === event.currentTarget &&
					event.key === "Enter" &&
					tool !== "select" &&
					!disabled
				) {
					event.preventDefault();
					onPlace({ x: size.width / 2, y: size.height / 2 });
				}
			}}
		>
			<PageCanvas
				page={page}
				scale={scale}
				label={pageLabel}
				previewUrl={previewUrl}
			/>
			<div
				className="absolute top-0 left-0 origin-top-left"
				style={{
					width: size.width,
					height: size.height,
					transform: `scale(${scale})`,
				}}
			>
				{children}
				{displayed.map((el) => {
					const b = elementBox(el);
					const style: CSSProperties = {
						left: b.x,
						top: b.y,
						width: Math.max(1, b.width),
						height: Math.max(1, b.height),
						outline: selectionIds.includes(el.id)
							? `${1.5 / scale}px dashed var(--ring)`
							: undefined,
						pointerEvents:
							tool !== "select" || el.kind === "line" ? "none" : "auto",
					};
					return (
						<div
							key={el.id}
							role="button"
							tabIndex={tool === "select" ? 0 : -1}
							aria-pressed={selectionIds.includes(el.id)}
							aria-label={
								el.kind === "text"
									? el.text || t("pdfEditor.text")
									: t(
											`pdfEditor.${el.kind === "image" && el.role === "signature" ? "signature" : el.kind}`,
										)
							}
							className="absolute touch-none cursor-move select-none"
							style={style}
							title={t("pdfEditor.overlay")}
							onPointerDown={(e) => begin(e, el, "move")}
							onClick={(e) => {
								if (tool === "select") {
									e.stopPropagation();
									if (!disabled && !e.shiftKey && !e.ctrlKey && !e.metaKey)
										onSelect(el.id);
								}
							}}
							onDoubleClick={(event) => {
								if (!disabled && el.kind === "text" && tool === "select")
									onEditText(el.id, { x: event.clientX, y: event.clientY });
							}}
							onKeyDown={(e) => {
								if (!disabled && (e.key === "Enter" || e.key === " ")) {
									e.preventDefault();
									onSelect(el.id);
									if (el.kind === "text") onEditText(el.id);
								}
							}}
						>
							{el.kind === "redact" &&
							elements.some(
								(e) => e.kind === "text" && e.replaces === el.id,
							) ? (
								<PdfInlineBackground />
							) : (
								<Content element={el} />
							)}
							{tool === "select" && !(el.kind === "text" && el.replaces) && (
								<PdfOverlayLabel label={t("pdfEditor.overlay")} />
							)}
						</div>
					);
				})}
				{inline}
				{tool === "redact" && !disabled && (
					<RedactionSurface
						onPointerDown={(event) => {
							if (event.button !== 0 || start.current) return;
							event.currentTarget.setPointerCapture(event.pointerId);
							start.current = {
								point: point(event.clientX, event.clientY),
								pointer: event.pointerId,
							};
						}}
						onPointerMove={(event) => {
							if (start.current) setDrawing(drawnBox(event));
						}}
						onPointerUp={(event) => {
							const box = drawnBox(event);
							if (!box || !start.current) return;
							skipClick.current = true;
							onPlace(
								box,
								box.width * scale >= 2 && box.height * scale >= 2
									? { width: box.width, height: box.height }
									: undefined,
							);
							start.current = null;
							setDrawing(null);
						}}
						onLostPointerCapture={() => {
							start.current = null;
							setDrawing(null);
						}}
					>
						{drawing && <RedactionOutline {...drawing} />}
					</RedactionSurface>
				)}
				{active &&
					tool === "select" &&
					grips(active).map(([handle, x, y]) => (
						<button
							key={handle}
							type="button"
							aria-label={t("pdfEditor.resize", {
								handle: t(`pdfEditor.${handle}`),
							})}
							disabled={disabled}
							className="absolute touch-none border border-foreground bg-background"
							style={{
								width: 12 / scale,
								height: 12 / scale,
								left: Math.max(
									0,
									Math.min(size.width - 12 / scale, x - 6 / scale),
								),
								top: Math.max(
									0,
									Math.min(size.height - 12 / scale, y - 6 / scale),
								),
								cursor:
									handle === "start" || handle === "end"
										? "crosshair"
										: `${handle}-resize`,
							}}
							onPointerDown={(e) => begin(e, active, handle)}
							onClick={(e) => e.stopPropagation()}
							onKeyDown={(e) => {
								const delta = arrowDelta(e);
								if (delta) {
									e.preventDefault();
									e.stopPropagation();
									onReplace(transformElement(active, handle, delta, size));
								}
							}}
						/>
					))}
			</div>
		</div>
	);
}
