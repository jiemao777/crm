export type WorkbenchQuery<T> = {
	data: T | undefined;
	isPending: boolean;
	isError: boolean;
	isFetching: boolean;
	error: { message: string } | null;
	refetch: () => unknown;
};
