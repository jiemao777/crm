import { z } from "zod";

export const customerScheduleExclusions = z
	.array(
		z
			.number()
			.int()
			.nonnegative()
			.max(Number.MAX_SAFE_INTEGER - 1),
	)
	.max(1000)
	.refine(
		(values) => new Set(values).size === values.length,
		"Duplicate excluded occurrence",
	);
