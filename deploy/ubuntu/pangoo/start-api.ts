import { createApp } from "../../../apps/api/src/create-app";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	process.env.NODE_ENV !== "production" ||
	database.hostname !== "127.0.0.1" ||
	database.port !== "55460" ||
	database.pathname !== "/crm_pangoo"
) {
	throw new Error("Unexpected Pangoo deployment configuration");
}

const app = await createApp();
app.enableShutdownHooks();
await app.listen(3301, "127.0.0.1");
