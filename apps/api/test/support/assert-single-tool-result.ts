export function assertSingleToolResult<T extends object>(
	result: T,
): asserts result is Exclude<T, AsyncIterable<unknown>> {
	if (Symbol.asyncIterator in result)
		throw new Error(
			"Expected a single tool result, received an async iterable",
		);
}
