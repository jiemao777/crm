import {
	PDF_SPLIT_MAX_PARTS,
	pdfToolPagePlanInput,
	pdfToolSplitInput,
	type PdfPagePlanPage,
	type PdfToolPagePlan,
	type PdfToolSplitInput,
} from "@crm/db/pdf-tools-contracts";

export type SourceFile = {
	id: string;
	name: string;
	sha256: string;
	pageCount: number;
};
export type PlanPage = PdfPagePlanPage & { id: string };
export type Settings = Pick<
	PdfToolPagePlan,
	"watermark" | "pageNumbers" | "name"
>;
export type Plan = { pages: PlanPage[]; settings: Settings };
export type History = { plan: Plan; past: Plan[]; future: Plan[] };

export function initialPlan(files: SourceFile[]): History {
	const pages = files.flatMap((file, source) =>
		Array.from(
			{ length: file.pageCount },
			(_, page): PlanPage => ({
				id: file.id + ":" + page,
				type: "source",
				source,
				page,
				rotate: 0,
			}),
		),
	);
	return { plan: { pages, settings: {} }, past: [], future: [] };
}

type Action =
	| { type: "undo" }
	| { type: "redo" }
	| { type: "move" | "rotate"; ids: Set<string>; direction: -1 | 1 }
	| { type: "drop"; from: string; to: string }
	| { type: "delete"; ids: Set<string> }
	| { type: "blank"; after?: string; id: string; landscape: boolean }
	| { type: "settings"; settings: Settings };

function changePages(
	pages: PlanPage[],
	action: Exclude<Action, { type: "undo" | "redo" } | { type: "settings" }>,
): PlanPage[] {
	switch (action.type) {
		case "delete":
			return pages.filter((page) => !action.ids.has(page.id));
		case "rotate":
			return pages.map((page) => {
				if (!action.ids.has(page.id)) return page;
				if (page.type === "blank")
					return { ...page, width: page.height, height: page.width };
				const angles = [0, 90, 180, 270] as const;
				return {
					...page,
					rotate: angles[(page.rotate / 90 + action.direction + 4) % 4]!,
				};
			});
		case "move": {
			const sorted = [...pages];
			for (let step = 0; step < sorted.length; step++) {
				const index = action.direction === -1 ? step : sorted.length - 1 - step;
				const page = sorted[index]!;
				const other = index + action.direction;
				const neighbor = sorted[other];
				if (
					action.ids.has(page.id) &&
					neighbor &&
					!action.ids.has(neighbor.id)
				) {
					sorted[other] = page;
					sorted[index] = neighbor;
				}
			}
			return sorted;
		}
		case "drop": {
			const from = pages.findIndex((p) => p.id === action.from);
			const to = pages.findIndex((p) => p.id === action.to);
			if (from < 0 || to < 0 || from === to) return pages;
			const sorted = [...pages];
			sorted.splice(from, 1);
			sorted.splice(to, 0, pages[from]!);
			return sorted;
		}
		case "blank": {
			const insertion = action.after
				? pages.findIndex((p) => p.id === action.after)
				: -1;
			const index = insertion < 0 ? pages.length : insertion + 1;
			const blank: PlanPage = {
				id: action.id,
				type: "blank",
				width: action.landscape ? 841.89 : 595.28,
				height: action.landscape ? 595.28 : 841.89,
			};
			return [...pages.slice(0, index), blank, ...pages.slice(index)];
		}
	}
}

export function planReducer(state: History, action: Action): History {
	if (action.type === "undo" || action.type === "redo") {
		const back = action.type === "undo";
		const stack = back ? state.past : state.future;
		const plan = stack.at(-1);
		if (!plan) return state;
		return {
			plan,
			past: back ? stack.slice(0, -1) : [...state.past, state.plan],
			future: back ? [...state.future, state.plan] : stack.slice(0, -1),
		};
	}
	const plan = { ...state.plan };
	if (action.type === "settings") plan.settings = action.settings;
	else {
		plan.pages = changePages(plan.pages, action);
		if (
			plan.pages.length === state.plan.pages.length &&
			plan.pages.every((p, i) => p === state.plan.pages[i])
		)
			return state;
	}
	return { plan, past: [...state.past.slice(-99), state.plan], future: [] };
}

export function buildPlan(files: SourceFile[], plan: Plan) {
	if (
		plan.pages.some(
			(p) =>
				p.type === "source" &&
				(!files[p.source] || p.page >= files[p.source]!.pageCount),
		)
	)
		throw new Error("PAGE_PLAN_INVALID");
	const input = pdfToolPagePlanInput.safeParse({
		sources: files.map(({ id: fileId, sha256 }) => ({ fileId, sha256 })),
		pages: plan.pages,
		...plan.settings,
		name: plan.settings.name?.trim() || undefined,
	});
	if (!input.success) throw new Error("PAGE_PLAN_INVALID");
	return input.data;
}

type SplitError =
	| "pdfPlan.invalidInterval"
	| "pdfPlan.invalidRange"
	| "pdfPlan.outOfBounds"
	| "pdfPlan.reversed"
	| "pdfPlan.tooMany";
type SplitResult =
	| { ranges: PdfToolSplitInput["ranges"]; error?: never }
	| { error: SplitError; ranges?: never };

export function splitRanges(
	mode: "every" | "custom",
	value: string,
	count: number,
): SplitResult {
	if (!Number.isInteger(count) || count < 1)
		return { error: "pdfPlan.outOfBounds" };
	if (mode === "every") {
		const n = Number(value);
		if (!/^\d+$/.test(value.trim()) || !Number.isSafeInteger(n) || n < 1)
			return { error: "pdfPlan.invalidInterval" };
		const parts = Math.ceil(count / n);
		if (parts > PDF_SPLIT_MAX_PARTS) return { error: "pdfPlan.tooMany" };
		return {
			ranges: Array.from({ length: parts }, (_, i) => ({
				start: i * n,
				end: Math.min((i + 1) * n, count) - 1,
			})),
		};
	}
	const parts = value.split(/[,，]/);
	if (parts.length > PDF_SPLIT_MAX_PARTS) return { error: "pdfPlan.tooMany" };
	const ranges = [];
	for (const part of parts) {
		const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
		if (!match) return { error: "pdfPlan.invalidRange" };
		const start = Number(match[1]),
			end = Number(match[2] ?? match[1]);
		if (start < 1 || start > count || end < 1 || end > count)
			return { error: "pdfPlan.outOfBounds" };
		if (end < start) return { error: "pdfPlan.reversed" };
		ranges.push({ start: start - 1, end: end - 1 });
	}
	return { ranges };
}

export function buildSplit(
	file: SourceFile,
	ranges: PdfToolSplitInput["ranges"],
) {
	const input = pdfToolSplitInput.safeParse({
		fileId: file.id,
		baseSha256: file.sha256,
		ranges,
	});
	if (
		!input.success ||
		ranges.some((r) => r.end >= file.pageCount || r.start > r.end)
	)
		throw new Error("PAGE_PLAN_INVALID");
	return input.data;
}
