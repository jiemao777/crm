import { describe, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { shouldRetryQuery } from "../lib/trpc/query-retry";

const failure = (status: number) =>
	TRPCClientError.from({
		error: {
			code: -32003,
			message: "Request rejected",
			data: { httpStatus: status },
		},
	});

describe("query retry policy", () => {
	for (const status of [400, 401, 403, 404, 409, 422]) {
		test(`does not repeat an HTTP ${status} rejection`, async () => {
			const client = new QueryClient();
			let calls = 0;
			try {
				await expect(
					client.fetchQuery({
						queryKey: ["rejected", status],
						retry: shouldRetryQuery,
						retryDelay: 0,
						queryFn: async () => {
							calls += 1;
							throw failure(status);
						},
					}),
				).rejects.toThrow("Request rejected");
				expect(calls).toBe(1);
			} finally {
				client.clear();
			}
		});
	}

	for (const status of [408, 429, 500, 503]) {
		test(`recovers from a temporary HTTP ${status} failure`, async () => {
			const client = new QueryClient();
			let calls = 0;
			try {
				const result = await client.fetchQuery({
					queryKey: ["temporary", status],
					retry: shouldRetryQuery,
					retryDelay: 0,
					queryFn: async () => {
						calls += 1;
						if (calls < 3) throw failure(status);
						return "ready";
					},
				});
				expect(result).toBe("ready");
				expect(calls).toBe(3);
			} finally {
				client.clear();
			}
		});
	}

	test("stops after three retries for a persistent network failure", async () => {
		const client = new QueryClient();
		let calls = 0;
		try {
			await expect(
				client.fetchQuery({
					queryKey: ["offline"],
					retry: shouldRetryQuery,
					retryDelay: 0,
					queryFn: async () => {
						calls += 1;
						throw new TypeError("Failed to fetch");
					},
				}),
			).rejects.toThrow("Failed to fetch");
			expect(calls).toBe(4);
		} finally {
			client.clear();
		}
	});
});
