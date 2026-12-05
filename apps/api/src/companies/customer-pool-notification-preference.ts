import type { Db } from "@crm/db";
import { z } from "zod";

const settingsSchema = z.object({
	defaults: z.object({
		customerPoolEmailNotifications: z.boolean().optional(),
	}),
});

export async function customerPoolEmailNotificationsEnabled(
	db: Db,
	userId: string,
) {
	const preference = await db.mailPreference.findUnique({
		where: { userId },
		select: { settings: true },
	});
	if (!preference) return true;
	const parsed = settingsSchema.safeParse(preference.settings);
	return (
		parsed.success &&
		(parsed.data.defaults.customerPoolEmailNotifications ?? true)
	);
}
