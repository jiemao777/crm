import {
	PDF_PAGE_PLAN_MAX_PAGES,
	PDF_SPLIT_MAX_PARTS,
	type PdfToolPagePlanInput,
	type PdfToolSplitInput,
} from "@crm/db/pdf-tools-contracts";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardTitle,
} from "@crm/ui/components/card";
import { Input } from "@crm/ui/components/input";
import { Label } from "@crm/ui/components/label";
import {
	PdfPlanLayout,
	PdfPlanToolbar,
} from "@crm/ui/components/pdf-page-grid";
import { useId, useReducer, useRef, useState, type ReactNode } from "react";
import {
	PageShell,
	PageShellActions,
	PageShellDescription,
	PageShellHeader,
	PageShellTitle,
} from "@/components/page-shell";
import { useLanguage } from "@/lib/i18n";
import {
	buildPlan,
	buildSplit,
	initialPlan,
	planReducer,
	splitRanges,
	type SourceFile,
} from "./page-plan";
import { PlanGrid } from "./plan-grid";
import { PlanSettings } from "./plan-settings";

type ScreenProps = {
	files: SourceFile[];
	busy: boolean;
	error: string;
	onClose: () => void;
};
function Screen({
	files,
	busy,
	error,
	onClose,
	title,
	save,
	valid,
	children,
}: ScreenProps & {
	title: string;
	save: () => void;
	valid: boolean;
	children: ReactNode;
}) {
	const { t } = useLanguage();
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellTitle>{title}</PageShellTitle>
				<PageShellDescription>
					{files.map((f) => f.name).join(" · ")}
				</PageShellDescription>
				<PageShellActions>
					<Button
						variant="outline"
						disabled={busy}
						aria-label={t("common.close")}
						onClick={onClose}
					>
						{t("common.close")}
					</Button>
					<Button
						disabled={busy || !valid}
						aria-label={t("common.save")}
						onClick={save}
					>
						{t(busy ? "pdfEditor.saving" : "common.save")}
					</Button>
				</PageShellActions>
			</PageShellHeader>
			{error && <p role="alert">{error}</p>}
			<fieldset disabled={busy}>{children}</fieldset>
		</PageShell>
	);
}

export function Organizer(
	props: ScreenProps & { onSave: (build: () => PdfToolPagePlanInput) => void },
) {
	const { t } = useLanguage();
	const [state, dispatch] = useReducer(planReducer, props.files, initialPlan);
	const [selected, setSelected] = useState<Set<string>>(() => new Set());
	const nextBlank = useRef(0);
	const { plan } = state;
	const selectedPages = plan.pages.filter((p) => selected.has(p.id));
	const count = selectedPages.length;
	const remove = () => dispatch({ type: "delete", ids: selected });
	function blank(landscape: boolean) {
		const id = "blank-" + nextBlank.current++;
		dispatch({ type: "blank", id, after: selectedPages.at(-1)?.id, landscape });
		setSelected(new Set([id]));
	}
	function toggle(id: string) {
		setSelected((current) => {
			const next = new Set(current);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}
	const valid =
		!!plan.pages.length &&
		plan.pages.length <= PDF_PAGE_PLAN_MAX_PAGES &&
		(!plan.settings.watermark || !!plan.settings.watermark.text.trim());
	return (
		<Screen
			{...props}
			title={t(props.files.length === 1 ? "pdfPlan.organize" : "pdfPlan.merge")}
			valid={valid}
			save={() => props.onSave(() => buildPlan(props.files, plan))}
		>
			<div
				onKeyDown={(event) => {
					if (
						!(event.ctrlKey || event.metaKey) ||
						event.target instanceof HTMLInputElement ||
						props.busy
					)
						return;
					const key = event.key.toLowerCase();
					if (key !== "z" && key !== "y") return;
					event.preventDefault();
					dispatch({ type: key === "y" || event.shiftKey ? "redo" : "undo" });
				}}
			>
				<PdfPlanLayout>
					<Card>
						<CardContent>
							<CardTitle>{t("pdfPlan.editPages")}</CardTitle>
							<CardDescription>{t("pdfPlan.instructions")}</CardDescription>
							<PdfPlanToolbar>
								{(["up", "down", "left", "right"] as const).map((key) => (
									<Button
										key={key}
										size="sm"
										variant="outline"
										aria-label={t(`pdfPlan.${key}`)}
										disabled={!count}
										onClick={() =>
											dispatch({
												type:
													key === "up" || key === "down" ? "move" : "rotate",
												ids: selected,
												direction: key === "up" || key === "left" ? -1 : 1,
											})
										}
									>
										{t(`pdfPlan.${key}`)}
									</Button>
								))}
								<Button
									size="sm"
									variant="outline"
									disabled={!count}
									aria-label={t("common.delete")}
									onClick={remove}
								>
									{t("common.delete")}
								</Button>
								{(["portrait", "landscape"] as const).map((key) => (
									<Button
										size="sm"
										variant="outline"
										key={key}
										aria-label={t(`pdfPlan.${key}`)}
										disabled={plan.pages.length >= PDF_PAGE_PLAN_MAX_PAGES}
										onClick={() => blank(key === "landscape")}
									>
										{t(`pdfPlan.${key}`)}
									</Button>
								))}
								{(["undo", "redo"] as const).map((key) => (
									<Button
										key={key}
										size="sm"
										variant="ghost"
										aria-label={t(`pdfEditor.${key}`)}
										disabled={
											!(key === "undo" ? state.past : state.future).length
										}
										onClick={() => dispatch({ type: key })}
									>
										{t(`pdfEditor.${key}`)}
									</Button>
								))}
							</PdfPlanToolbar>
							<p role="status">
								{t("pdfPlan.summary", { total: plan.pages.length, count })}
							</p>
							{!plan.pages.length && <p>{t("pdfPlan.deleteAll")}</p>}
							{plan.pages.length > PDF_PAGE_PLAN_MAX_PAGES && (
								<p role="alert">
									{t("pdfPlan.pageLimit", { count: PDF_PAGE_PLAN_MAX_PAGES })}
								</p>
							)}
							<PlanGrid
								files={props.files}
								plan={plan}
								selected={selected}
								toggle={toggle}
								drop={(from, to) => dispatch({ type: "drop", from, to })}
								remove={remove}
								disabled={props.busy}
							/>
						</CardContent>
					</Card>
					<PlanSettings
						settings={plan.settings}
						change={(settings) => dispatch({ type: "settings", settings })}
					/>
				</PdfPlanLayout>
			</div>
		</Screen>
	);
}

export function SplitView(
	props: ScreenProps & { onSave: (build: () => PdfToolSplitInput) => void },
) {
	const { t } = useLanguage();
	const [mode, setMode] = useState<"every" | "custom">("every");
	const [interval, setInterval] = useState("1");
	const [custom, setCustom] = useState("");
	const id = useId();
	const file = props.files[0]!;
	const every = mode === "every";
	const { ranges, error } = splitRanges(
		mode,
		every ? interval : custom,
		file.pageCount,
	);
	return (
		<Screen
			{...props}
			title={t("pdfPlan.split")}
			valid={!!ranges}
			save={() => {
				if (ranges) props.onSave(() => buildSplit(file, ranges));
			}}
		>
			<PdfPlanLayout>
				<Card>
					<CardContent>
						<CardTitle>{t("pdfPlan.split")}</CardTitle>
						<PdfPlanToolbar>
							{(["every", "custom"] as const).map((key) => (
								<Button
									key={key}
									variant={mode === key ? "default" : "outline"}
									aria-label={t(`pdfPlan.${key}`)}
									aria-pressed={mode === key}
									onClick={() => setMode(key)}
								>
									{mode === key && "✓ "}
									{t(`pdfPlan.${key}`)}
								</Button>
							))}
						</PdfPlanToolbar>
						<Label htmlFor={id}>
							{t(every ? "pdfPlan.interval" : "pdfPlan.ranges")}
						</Label>
						<Input
							id={id}
							inputMode={every ? "numeric" : "text"}
							value={every ? interval : custom}
							onChange={(e) =>
								(every ? setInterval : setCustom)(e.target.value)
							}
							aria-invalid={!!error}
						/>
						{error && (
							<p role="alert">{t(error, { count: PDF_SPLIT_MAX_PARTS })}</p>
						)}
					</CardContent>
				</Card>
				<Card>
					<CardContent>
						<CardTitle>{t("pdfTools.preview")}</CardTitle>
						<p role="status">
							{t("pdfPlan.preview", { count: ranges?.length ?? 0 })}
						</p>
						{ranges && (
							<ol>
								{ranges.map(({ start, end }, i) => (
									<li key={i}>
										{t("pdfPlan.part", {
											part: i + 1,
											start: start + 1,
											end: end + 1,
										})}
									</li>
								))}
							</ol>
						)}
					</CardContent>
				</Card>
			</PdfPlanLayout>
		</Screen>
	);
}
