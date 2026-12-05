import { TRPCClientError } from "@trpc/client";

export function shouldRetryQuery(
	failureCount: number,
	error: unknown,
): boolean {
	if (failureCount >= 3) return false;
	const status =
		error instanceof TRPCClientError ? error.data?.httpStatus : undefined;
	return !(
		typeof status === "number" &&
		status >= 400 &&
		status < 500 &&
		status !== 408 &&
		status !== 429
	);
}
