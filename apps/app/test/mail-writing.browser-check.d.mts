export function checkMailWritingBrowser(
	fixture: {
		url: string;
		apiUrl: string;
		slug: string;
		sourceThreadId: string;
		sessions: { cookieName: string; cookieValue: string }[];
	},
	directory: string,
	browserRequest?: (
		path: string,
		body?: string,
	) => Promise<Record<string, unknown>>,
): Promise<{ passed: number; checks: string[] }>;
