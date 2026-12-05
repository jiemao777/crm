import { expect, test } from "bun:test";
import { TimelineMarker } from "@crm/ui/components/timeline-marker";
import { renderToStaticMarkup } from "react-dom/server";
import { activityMarkerTone } from "@/components/crm/timeline/activity-icon";

test("mail, calls, notes and schedules have distinct semantic icon colors", () => {
	expect(activityMarkerTone.EMAIL).toBe("mail");
	expect(
		new Set([
			activityMarkerTone.EMAIL,
			activityMarkerTone.CALL,
			activityMarkerTone.NOTE,
			activityMarkerTone.MEETING,
		]).size,
	).toBe(4);
});

test("colored markers retain accessible labels and icon content", () => {
	const html = renderToStaticMarkup(
		<TimelineMarker tone="mail" role="img" aria-label="邮件">
			<svg />
		</TimelineMarker>,
	);
	expect(html).toContain('data-tone="mail"');
	expect(html).toContain('aria-label="邮件"');
	expect(html).toContain("<svg");
});

test("existing callers retain the default palette", () => {
	expect(renderToStaticMarkup(<TimelineMarker />)).toContain(
		'data-tone="default"',
	);
});
