import type { Db } from "@crm/db";

export function recordPermissionReads(database: Db): Db {
	const delegates = new Map<string, object>();
	const pending = new Map<string, Promise<unknown>>();
	const reads = new Set(["findUnique", "findFirst", "findMany", "count"]);
	return new Proxy(database, {
		get(target, model) {
			const delegate = Reflect.get(target, model);
			if (
				typeof model !== "string" ||
				!delegate ||
				typeof delegate !== "object"
			)
				return delegate;
			if (!delegates.has(model)) {
				delegates.set(
					model,
					new Proxy(delegate, {
						get(target, operation) {
							const method = Reflect.get(target, operation);
							if (
								typeof operation !== "string" ||
								!reads.has(operation) ||
								typeof method !== "function"
							)
								return method;
							return (...args: unknown[]) => {
								const key = `${model}.${operation}:${JSON.stringify(args)}`;
								let result = pending.get(key);
								if (!result) {
									result = Promise.resolve().then(() =>
										Reflect.apply(method, target, args),
									);
									pending.set(key, result);
								}
								return result;
							};
						},
					}),
				);
			}
			return delegates.get(model);
		},
	});
}
