"use client";

import type * as React from "react";
import { createContext, useCallback, useContext, useState } from "react";
import { Table, TableCell, TableHead, TableRow } from "@crm/ui/components/table";

type SpreadsheetBorder = { style: "solid" | "dashed" | "dotted" | "double"; width: number; color: string } | null;

export type SpreadsheetCellAppearance = {
	bold: boolean;
	italic: boolean;
	underline: boolean;
	strike: boolean;
	fontSize: number;
	fontFamily: string;
	textColor: string | null;
	fillColor: string | null;
	horizontal: "left" | "center" | "right" | "justify";
	vertical: "top" | "middle" | "bottom";
	wrapText: boolean;
	borders: { top: SpreadsheetBorder; right: SpreadsheetBorder; bottom: SpreadsheetBorder; left: SpreadsheetBorder };
};

type SpreadsheetFontAppearance = Pick<SpreadsheetCellAppearance, "bold" | "italic" | "underline" | "strike" | "fontSize" | "fontFamily" | "textColor">;

const SpreadsheetFreezeContext = createContext<{
	rows: number;
	columns: number;
	rowOffsets: Map<number, number>;
	columnOffsets: Map<number, number>;
	measureRow: (row: number, height: number) => void;
} | null>(null);

function frozenPosition(row: number | undefined, column: number | undefined, context: React.ContextType<typeof SpreadsheetFreezeContext>): React.CSSProperties {
	if (!context) return {};
	const top = row !== undefined && row <= context.rows ? context.rowOffsets.get(row) : undefined;
	const left = column !== undefined && column <= context.columns ? context.columnOffsets.get(column) : undefined;
	return top !== undefined || left !== undefined ? { position: "sticky", top, left, zIndex: top !== undefined && left !== undefined ? 3 : 2 } : {};
}

export function SpreadsheetRichText({ runs }: { runs: { text: string; appearance: SpreadsheetFontAppearance }[] }) {
	return <>{runs.map((run, index) => <span key={`${index}:${run.text}`} style={{
		fontWeight: run.appearance.bold ? "bold" : "normal",
		fontStyle: run.appearance.italic ? "italic" : "normal",
		fontSize: `${run.appearance.fontSize}pt`,
		fontFamily: JSON.stringify(run.appearance.fontFamily),
		color: run.appearance.textColor ?? "#000000",
		textDecoration: [run.appearance.underline ? "underline" : "", run.appearance.strike ? "line-through" : ""].filter(Boolean).join(" ") || "none",
	}}>{run.text}</span>)}</>;
}

function borderCss(border: SpreadsheetBorder) {
	return border ? `${border.width}px ${border.style} ${border.color}` : "none";
}

function columnNumber(address: string | undefined) {
	return address ? [...address.replace(/[0-9]+$/, "")].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0) : undefined;
}

export function SpreadsheetColumnHeader({ address, children }: { address?: string; children: React.ReactNode }) {
	const context = useContext(SpreadsheetFreezeContext);
	return <TableHead className="bg-white" style={context ? address ? frozenPosition(undefined, columnNumber(address), context) : { position: "sticky", left: 0, zIndex: 4 } : undefined}>{children}</TableHead>;
}

export function SpreadsheetTable({ columns, rows = [], freeze, children }: {
	columns: { column: number; width: number }[];
	rows?: { row: number; height: number }[];
	freeze?: { rows: number; columns: number } | null;
	children: React.ReactNode;
}) {
	const [measured, setMeasured] = useState<Record<number, number>>({});
	const measureRow = useCallback((row: number, height: number) => {
		setMeasured((previous) => previous[row] === height ? previous : { ...previous, [row]: height });
	}, []);
	const widths = columns.map(({ width }) => Math.max(1, Math.round(width * 7 + 5)));
	const rowOffsets = new Map<number, number>();
	const columnOffsets = new Map<number, number>();
	let top = 36;
	for (const row of rows) {
		rowOffsets.set(row.row, top);
		top += measured[row.row] ?? row.height * 4 / 3;
	}
	let left = 40;
	for (const [index, column] of columns.entries()) {
		columnOffsets.set(column.column, left);
		left += widths[index] ?? 0;
	}
	return (
		<SpreadsheetFreezeContext.Provider value={freeze ? { ...freeze, rowOffsets, columnOffsets, measureRow } : null}>
		<Table className="bg-white text-black" containerClassName={freeze ? "max-h-96 overflow-auto [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_thead]:bg-white [&_thead_th]:h-9" : undefined} style={{ tableLayout: "fixed", width: 40 + widths.reduce((sum, width) => sum + width, 0) }}>
			<colgroup>
				<col style={{ width: 40 }} />
				{columns.map((column, index) => <col key={column.column} style={{ width: widths[index] }} />)}
			</colgroup>
			{children}
		</Table>
		</SpreadsheetFreezeContext.Provider>
	);
}

export function SpreadsheetRow({ height, row, children }: {
	height: number;
	row?: number;
	children: React.ReactNode;
}) {
	const context = useContext(SpreadsheetFreezeContext);
	const measureRow = context?.measureRow;
	const measure = useCallback((node: HTMLTableRowElement | null) => {
		if (!node || row === undefined || !measureRow) return;
		const update = () => measureRow(row, node.getBoundingClientRect().height);
		update();
		const observer = new ResizeObserver(update);
		observer.observe(node);
		return () => observer.disconnect();
	}, [row, measureRow]);
	return <TableRow ref={measure} className="border-0 hover:bg-transparent" style={{ height: `${height}pt` }}>{children}</TableRow>;
}

export function SpreadsheetCell({ appearance, children, selection, row, column, columnAddress, ...props }: Omit<React.ComponentProps<"td">, "className" | "style"> & { appearance: SpreadsheetCellAppearance; row?: number; column?: number; columnAddress?: string; selection?: { label: string; disabled: boolean; selected: boolean; onSelect: () => void } }) {
	const context = useContext(SpreadsheetFreezeContext);
	return <TableCell className="overflow-hidden px-1 py-0" style={{
		...frozenPosition(row, column ?? columnNumber(columnAddress), context),
		fontWeight: appearance.bold ? "bold" : "normal",
		fontStyle: appearance.italic ? "italic" : "normal",
		fontSize: `${appearance.fontSize}pt`,
		fontFamily: JSON.stringify(appearance.fontFamily),
		color: appearance.textColor ?? "#000000",
		backgroundColor: appearance.fillColor ?? "#ffffff",
		textDecoration: [appearance.underline ? "underline" : "", appearance.strike ? "line-through" : ""].filter(Boolean).join(" ") || "none",
		textAlign: appearance.horizontal,
		verticalAlign: appearance.vertical,
		whiteSpace: appearance.wrapText ? "pre-wrap" : "pre",
		overflowWrap: appearance.wrapText ? "anywhere" : "normal",
		borderTop: borderCss(appearance.borders.top),
		borderRight: borderCss(appearance.borders.right),
		borderBottom: borderCss(appearance.borders.bottom),
		borderLeft: borderCss(appearance.borders.left),
	}} {...props}>{selection ? <button type="button" aria-label={selection.label} aria-pressed={selection.selected} disabled={selection.disabled} onClick={selection.onSelect} className="block min-h-6 w-full text-inherit outline-offset-2 focus-visible:outline-2 focus-visible:outline-primary" style={{ textAlign: "inherit", font: "inherit", whiteSpace: "inherit", overflowWrap: "inherit" }}>{children || "\u00a0"}</button> : children}</TableCell>;
}

export function SpreadsheetRowHeader({ children, row }: { children: React.ReactNode; row?: number }) {
	const context = useContext(SpreadsheetFreezeContext);
	return <th scope="row" className="bg-white px-1 py-0 text-left font-normal text-muted-foreground" style={context ? { ...frozenPosition(row, undefined, context), position: "sticky", left: 0, zIndex: row !== undefined && row <= context.rows ? 4 : 3 } : undefined}>{children}</th>;
}
