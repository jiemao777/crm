export type CustomerTaskExpression =
	| { condition: number }
	| {
			operator: "AND" | "OR";
			left: CustomerTaskExpression;
			right: CustomerTaskExpression;
	  };

export function parseCustomerTaskExpression(
	raw: string,
	conditionCount: number,
): CustomerTaskExpression {
	if (
		!Number.isInteger(conditionCount) ||
		conditionCount < 1 ||
		conditionCount > 128 ||
		raw.length > 2000
	)
		throw new Error("任务条件表达式范围无效");
	const tokens: string[] = [];
	const matcher = /\s*(\d+|AND\b|OR\b|[()])/iy;
	let offset = 0;
	while (offset < raw.length) {
		if (!raw.slice(offset).trim()) break;
		matcher.lastIndex = offset;
		const match = matcher.exec(raw);
		if (!match?.[1]) throw new Error("任务条件表达式仅支持编号、AND、OR和括号");
		tokens.push(match[1].toUpperCase());
		offset = matcher.lastIndex;
		if (tokens.length > 512) throw new Error("任务条件表达式过长");
	}
	let cursor = 0;
	const primary = (depth: number): CustomerTaskExpression => {
		if (depth > 32) throw new Error("任务条件表达式括号过深");
		const token = tokens[cursor++];
		if (token === "(") {
			const result = expression(depth + 1);
			if (tokens[cursor++] !== ")") throw new Error("任务条件表达式括号不匹配");
			return result;
		}
		if (!token || !/^[1-9]\d*$/.test(token))
			throw new Error("任务条件表达式缺少有效编号");
		const condition = Number(token);
		if (!Number.isSafeInteger(condition) || condition > conditionCount)
			throw new Error("任务条件表达式引用了不存在的条件");
		return { condition };
	};
	const conjunction = (depth: number): CustomerTaskExpression => {
		let node = primary(depth);
		while (tokens[cursor] === "AND") {
			cursor++;
			node = { operator: "AND", left: node, right: primary(depth) };
		}
		return node;
	};
	const expression = (depth: number): CustomerTaskExpression => {
		let node = conjunction(depth);
		while (tokens[cursor] === "OR") {
			cursor++;
			node = { operator: "OR", left: node, right: conjunction(depth) };
		}
		return node;
	};
	const result = expression(0);
	if (cursor !== tokens.length) throw new Error("任务条件表达式存在多余内容");
	return result;
}

export type CustomerTaskCompiledExpression<T> =
	| T
	| { AND: CustomerTaskCompiledExpression<T>[] }
	| { OR: CustomerTaskCompiledExpression<T>[] };

export function compileCustomerTaskExpression<T>(
	node: CustomerTaskExpression,
	conditions: readonly T[],
): CustomerTaskCompiledExpression<T> {
	if ("condition" in node) {
		const condition = conditions[node.condition - 1];
		if (condition === undefined)
			throw new Error("任务条件表达式引用了不存在的条件");
		return condition;
	}
	const children = [
		compileCustomerTaskExpression(node.left, conditions),
		compileCustomerTaskExpression(node.right, conditions),
	];
	return node.operator === "AND" ? { AND: children } : { OR: children };
}
