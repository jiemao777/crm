import type { CustomerSourceTarget, Prisma } from "@crm/db";
import { BadRequestException } from "@nestjs/common";
export class CustomerSourceSelectionRequired extends BadRequestException {}

export function customerSourceTargetWhere(
	target: CustomerSourceTarget,
	selectable = false,
) {
	const scope = {
		targets: { has: target },
		...(selectable && { enabled: true }),
	};
	return {
		...scope,
		OR: [{ parentId: null }, { parent: { is: scope } }],
	} satisfies Prisma.CustomerSourceWhereInput;
}

type SourceValueDatabase = {
	customerSource: {
		findUnique(input: {
			where: { normalizedName: string };
			select: {
				name: true;
				enabled: true;
				targets: true;
				parent: { select: { enabled: true; targets: true } };
			};
		}): Promise<{
			name: string;
			enabled: boolean;
			targets: CustomerSourceTarget[];
			parent?: { enabled: boolean; targets: CustomerSourceTarget[] } | null;
		} | null>;
		count(input: {
			where: ReturnType<typeof customerSourceTargetWhere>;
		}): Promise<number>;
	};
};

export async function resolveCustomerSourceValue(
	db: SourceValueDatabase,
	value: string | null | undefined,
	target: "LEAD" | "CUSTOMER" | "DEAL",
	previous?: string | null,
) {
	const name = value?.trim() || null;
	if (!name || name === previous) return name;
	const definition = await db.customerSource.findUnique({
		where: { normalizedName: name.toLowerCase() },
		select: {
			name: true,
			enabled: true,
			targets: true,
			parent: { select: { enabled: true, targets: true } },
		},
	});
	if (definition) {
		if (
			!definition.enabled ||
			!definition.targets.includes(target) ||
			(definition.parent &&
				(!definition.parent.enabled ||
					!definition.parent.targets.includes(target)))
		)
			throw new CustomerSourceSelectionRequired(
				"来源已停用或不适用于当前客户类型，请重新选择",
			);
		return definition.name;
	}
	if (
		await db.customerSource.count({ where: customerSourceTargetWhere(target) })
	)
		throw new CustomerSourceSelectionRequired("请选择已配置的客户来源");
	return name;
}

export async function resolveAdditionalLeadSources(
	db: SourceValueDatabase,
	values: string[],
	target: CustomerSourceTarget,
	primary: string | null,
	previous: string[] = [],
) {
	if (!primary && values.length)
		throw new CustomerSourceSelectionRequired("请选择客户来源");
	const resolved = await Promise.all(
		values.map((name) =>
			resolveCustomerSourceValue(
				db,
				name,
				target,
				previous.find((value) => value === name),
			),
		),
	);
	return [
		...new Set(
			resolved.filter((name): name is string => !!name && name !== primary),
		),
	];
}
