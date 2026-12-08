import type { PdfEditElement } from "@crm/db/pdf-tools-contracts";
import type { PDFPageProxy } from "pdfjs-dist";
import {
	useRef,
	useState,
	type CSSProperties,
	type KeyboardEvent,
	type PointerEvent,
} from "react";
import { useLanguage } from "@/lib/i18n";
import type { Tool } from "./editor-state";
import {
	elementBox,
	screenSize,
	screenToDisplay,
	transformElement,
	type Handle,
	type Point,
	type Size,
} from "./geometry";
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
	switch (element.kind) {
		case "text":
			return (
				<span
					className="block whitespace-pre"
					style={{
						fontSize: element.fontSize,
						lineHeight: element.lineHeight,
						color: element.color,
						textAlign: element.align,
					}}
				>
					{element.text}
				</span>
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
	page,
	size,
	scale,
	elements,
	selected,
	tool,
	disabled,
	onSelect,
	onPlace,
	onReplace,
	onEditText,
}: {
	page: PDFPageProxy;
	size: Size;
	scale: number;
	elements: PdfEditElement[];
	selected: string | null;
	tool: Tool;
	disabled: boolean;
	onSelect: (id: string | null) => void;
	onPlace: (point: Point) => void;
	onReplace: (element: PdfEditElement) => void;
	onEditText: (id: string) => void;
}) {
	const { t } = useLanguage();
	const surface = useRef<HTMLDivElement>(null);
	const gesture = useRef<Gesture | null>(null);
	const [preview, setPreview] = useState<PdfEditElement | null>(null);
	const displayed = elements.map((el) =>
		preview?.id === el.id ? preview : el,
	);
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
	function begin(
		event: PointerEvent<HTMLElement>,
		element: PdfEditElement,
		handle: Handle,
	) {
		if (disabled || tool !== "select" || event.button !== 0 || gesture.current)
			return;
		event.stopPropagation();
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
			onPointerMove={(e) => update(e, false)}
			onPointerUp={(e) => update(e, true)}
			onLostPointerCapture={() => {
				gesture.current = null;
				setPreview(null);
			}}
			onClick={(event) => {
				if (disabled) return;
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
			<PageCanvas page={page} scale={scale} label={pageLabel} />
			<div
				className="absolute top-0 left-0 origin-top-left"
				style={{
					width: size.width,
					height: size.height,
					transform: `scale(${scale})`,
				}}
			>
				{displayed.map((el) => {
					const b = elementBox(el);
					const style: CSSProperties = {
						left: b.x,
						top: b.y,
						width: Math.max(1, b.width),
						height: Math.max(1, b.height),
						outline:
							el.id === selected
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
							aria-pressed={el.id === selected}
							aria-label={
								el.kind === "text"
									? el.text || t("pdfEditor.text")
									: t(
											`pdfEditor.${el.kind === "image" && el.role === "signature" ? "signature" : el.kind}`,
										)
							}
							className="absolute touch-none cursor-move select-none"
							style={style}
							onFocus={() => {
								if (!disabled && tool === "select") onSelect(el.id);
							}}
							onPointerDown={(e) => begin(e, el, "move")}
							onClick={(e) => {
								if (tool === "select") {
									e.stopPropagation();
									if (!disabled) onSelect(el.id);
								}
							}}
							onDoubleClick={() => {
								if (!disabled && el.kind === "text" && tool === "select")
									onEditText(el.id);
							}}
							onKeyDown={(e) => {
								if (!disabled && (e.key === "Enter" || e.key === " ")) {
									e.preventDefault();
									onSelect(el.id);
									if (el.kind === "text") onEditText(el.id);
								}
							}}
						>
							<Content element={el} />
						</div>
					);
				})}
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
