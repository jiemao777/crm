import { expect, test } from "bun:test";
import type { PdfSourceObject } from "@crm/db/pdf-tools-contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { SourceObjectLayer } from "../components/pdf-editor/source-object-layer";
import { LanguageProvider } from "../lib/i18n";

const pageSize = { width: 595.276, height: 841.89 };

const fixtureObjects: PdfSourceObject[] = [
	{
		kind: "image",
		page: 0,
		id: "ad-bottom-right",
		deletable: true,
		fingerprint: "ad-digest",
		x: 324.44226,
		y: 741.89,
		width: 270.83334,
		height: 100,
		coversPage: false,
	},
	{
		kind: "image",
		page: 0,
		id: "scan-full-page",
		deletable: true,
		fingerprint: "scan-digest",
		x: 0,
		y: 0,
		width: 595.276,
		height: 841.89,
		coversPage: true,
	},
	{
		kind: "scan",
		regionType: "line",
		page: 0,
		id: "scan-line-1",
		imageId: "scan-full-page",
		deletable: true,
		x: 80,
		y: 120,
		width: 240,
		height: 14,
	},
	{
		kind: "scan",
		regionType: "graphic",
		page: 0,
		id: "scan-graphic-1",
		imageId: "scan-full-page",
		deletable: true,
		x: 40,
		y: 20,
		width: 60,
		height: 40,
	},
	{
		kind: "scan",
		regionType: "stamp",
		page: 0,
		id: "scan-stamp-1",
		imageId: "scan-full-page",
		deletable: true,
		x: 450,
		y: 520,
		width: 90,
		height: 90,
	},
];

test("object frames omit visible type labels, preserve accessibility attributes, stack smaller objects above larger scans, and show non-color selected indicators", () => {
	const html = renderToStaticMarkup(
		<LanguageProvider initialLanguage="zh">
			<SourceObjectLayer
				objects={fixtureObjects}
				selected={["ad-bottom-right"]}
				elements={[]}
				overlays={[]}
				scale={1.5}
				size={pageSize}
				disabled={false}
				onSelect={() => {}}
				onMove={() => {}}
				onEdit={() => {}}
			/>
		</LanguageProvider>,
	);
	const visibleText = html.replace(/<[^>]+>/g, "");
	expect(visibleText).not.toContain("原图");
	expect(visibleText).not.toContain("文字行");
	expect(visibleText).not.toContain("图形");
	expect(visibleText).not.toContain("印章");

	expect(html).toContain('aria-label="原图"');
	expect(html).toContain('title="原图"');
	expect(html).toContain('aria-label="文字行"');
	expect(html).toContain('aria-label="图形"');
	expect(html).toContain('aria-label="印章"');

	const scanPos = html.indexOf('data-object="scan-full-page"');
	const adPos = html.indexOf('data-object="ad-bottom-right"');
	const linePos = html.indexOf('data-object="scan-line-1"');
	expect(scanPos).toBeGreaterThan(-1);
	expect(adPos).toBeGreaterThan(scanPos);
	expect(linePos).toBeGreaterThan(adPos);

	expect(html.match(/data-selected-handle="true"/g)).toHaveLength(4);
	expect(html.match(/data-selected-badge="true"/g)).toHaveLength(1);
	expect(html).toContain('data-object="ad-bottom-right" data-resize="true"');
});
