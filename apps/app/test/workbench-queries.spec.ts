import { expect, test } from "bun:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { workbenchQueries } from "../app/(app)/[slug]/use-workbench-summary";

test("the greeting observes the dashboard's one summary request and all refreshes", async () => {
	const client = new QueryClient();
	let requests = 0;
	function observe(consumer: "greeting" | "dashboard") {
		const queries = workbenchQueries("me", "lark", null, consumer);
		return new QueryObserver(client, {
			queryKey: ["dashboard.summary", queries.input],
			enabled: queries.active,
			queryFn: async () => ++requests,
		});
	}
	const greeting = observe("greeting");
	const dashboard = observe("dashboard");
	const stopGreeting = greeting.subscribe(() => {});
	expect(requests).toBe(0);
	const stopDashboard = dashboard.subscribe(() => {});
	try {
		await dashboard.refetch();
		expect(requests).toBe(1);
		expect(greeting.getCurrentResult().data).toBe(1);
		await client.invalidateQueries();
		expect(requests).toBe(2);
		expect(greeting.getCurrentResult().data).toBe(2);
	} finally {
		stopGreeting();
		stopDashboard();
		client.clear();
	}
});

test("only the active view requests its extra panels and retains the chosen scope", () => {
	for (const scope of ["me", "everyone"] as const) {
		expect(workbenchQueries(scope, "lark", null, "dashboard")).toMatchObject({
			input: { scope, actionHub: true },
			insights: true,
			mail: true,
		});
		expect(workbenchQueries(scope, "classic", null, "dashboard")).toEqual({
			input: { scope },
			active: true,
			insights: true,
			mail: false,
		});
		for (const style of ["classic", "lark"] as const) {
			expect(workbenchQueries(scope, style, "tasks", "dashboard")).toEqual({
				input: { scope },
				active: true,
				insights: false,
				mail: false,
			});
		}
	}
});
