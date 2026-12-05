import relations from "./access-relations.json";
import type { Db } from "./client";
import type { EffectiveFields, FieldObject } from "./customer-field-access";
import { fieldGuardedQuery } from "./customer-field-database";

type Arguments = Record<string, unknown>;
type Relation = { model: string; list: boolean; optional: boolean };
const metadata: Record<string, Record<string, Relation>> = relations;
const reads = new Set([
	"findMany",
	"findFirst",
	"findFirstOrThrow",
	"findUnique",
	"findUniqueOrThrow",
	"count",
	"aggregate",
	"groupBy",
]);

function constrained(where: unknown, scope: Arguments): Arguments {
	const original =
		where && typeof where === "object" ? (where as Arguments) : {};
	const previous = original.AND;
	return {
		...original,
		AND: [
			scope,
			...(Array.isArray(previous) ? previous : previous ? [previous] : []),
		],
	};
}

function selection(
	model: string,
	args: Arguments,
	scopes: Record<string, Arguments>,
): Arguments {
	const result = { ...args };
	for (const key of ["select", "include"] as const) {
		const original = args[key];
		if (!original || typeof original !== "object") continue;
		const output: Arguments = { ...original };
		for (const [field, value] of Object.entries(output)) {
			if (!value) continue;
			if (field === "_count") {
				const count =
					value === true
						? {
								select: Object.fromEntries(
									Object.entries(metadata[model] ?? {})
										.filter(([, relation]) => relation.list)
										.map(([name]) => [name, true]),
								),
							}
						: (value as Arguments);
				const selected = count.select as Arguments | undefined;
				if (selected)
					output[field] = {
						...count,
						select: Object.fromEntries(
							Object.entries(selected).map(([name, entry]) => {
								const relation = metadata[model]?.[name];
								const scope = relation && scopes[relation.model];
								return [
									name,
									scope && entry
										? {
												...(entry === true ? {} : (entry as Arguments)),
												where: constrained(
													entry === true
														? undefined
														: (entry as Arguments).where,
													scope,
												),
											}
										: entry,
								];
							}),
						),
					};
				continue;
			}
			const relation = metadata[model]?.[field];
			if (!relation) continue;
			const nested = selection(
				relation.model,
				value === true ? {} : (value as Arguments),
				scopes,
			);
			const scope = scopes[relation.model];
			if (scope) nested.where = constrained(nested.where, scope);
			if (!relation.list && !relation.optional && nested.where) {
				result.where = constrained(result.where, {
					[field]: { is: nested.where },
				});
				delete nested.where;
			}
			output[field] = nested;
		}
		result[key] = output;
	}
	return result;
}

export type DatabaseAccessContext = {
	action?: string;
	fieldAccess?: EffectiveFields;
	fieldObject?: FieldObject;
	scopes: Record<string, Record<string, unknown>>;
	readScopes?: Record<string, Record<string, unknown>>;
	writeScopes?: Record<string, Record<string, unknown>>;
};

export function scopedDatabase(
	database: Db,
	currentAccess: () => DatabaseAccessContext | undefined,
	denied: (message: string) => Error = (message) => new Error(message),
): Db {
	const delegates = new Map<string, unknown>();
	return new Proxy(database, {
		get(target, property, receiver) {
			if (property === "$transaction")
				return (first: unknown, ...rest: unknown[]) =>
					typeof first === "function"
						? target.$transaction(
								(tx) => first(scopedDatabase(tx as Db, currentAccess, denied)),
								...(rest as []),
							)
						: target.$transaction(first as never, ...(rest as []));
			const value = Reflect.get(target, property, receiver);
			if (typeof property !== "string" || property.startsWith("$"))
				return typeof value === "function" ? value.bind(target) : value;
			const model = property[0]?.toUpperCase() + property.slice(1);
			if (!metadata[model] || !value || typeof value !== "object") return value;
			if (!delegates.has(property))
				delegates.set(
					property,
					new Proxy(value, {
						get(delegate, operation) {
							const method = Reflect.get(delegate, operation);
							if (typeof method !== "function" || typeof operation !== "string")
								return method;
							return (args: Arguments = {}) => {
								const context = currentAccess();
								if (!context) return method.call(delegate, args);
								const scope = context.scopes[model];
								const reading = reads.has(operation);
								const effectiveScopes = { ...context.scopes };
								if (reading)
									for (const [name, readScope] of Object.entries(
										context.readScopes ?? {},
									))
										effectiveScopes[name] = effectiveScopes[name]
											? constrained(effectiveScopes[name], readScope)
											: readScope;
								const guarded = selection(model, args, effectiveScopes);
								if (reading && effectiveScopes[model])
									guarded.where = constrained(
										guarded.where,
										effectiveScopes[model]!,
									);
								if (
									["create", "createMany", "createManyAndReturn"].includes(
										operation,
									)
								)
									delete guarded.where;
								if (scope) {
									if (
										[
											"update",
											"updateMany",
											"updateManyAndReturn",
											"delete",
											"deleteMany",
										].includes(operation)
									)
										guarded.where = constrained(
											guarded.where,
											context.writeScopes?.[model] ?? scope,
										);
									if (operation === "upsert" && model === "Activity") {
										guarded.where = constrained(
											guarded.where,
											context.writeScopes?.[model] ?? scope,
										);
									} else if (operation === "upsert")
										throw denied("受限记录不能通过合并写入修改");
								}
								return context.fieldAccess
									? fieldGuardedQuery(
											target,
											model,
											operation,
											guarded,
											context.fieldAccess,
											denied,
											(next) => method.call(delegate, next),
											context.fieldObject,
											context.action === "create" ? "create" : "update",
										)
									: method.call(delegate, guarded);
							};
						},
					}),
				);
			return delegates.get(property);
		},
	});
}
