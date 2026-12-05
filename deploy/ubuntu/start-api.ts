import { createApp } from "../../apps/api/src/create-app";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	process.env.NODE_ENV !== "production" ||
	database.hostname !== "127.0.0.1" ||
	database.port !== "55450" ||
	database.pathname !== "/crm_ingcho"
) {
	throw new Error("Unexpected Ubuntu deployment configuration.");
}

const app = await createApp();
app.enableShutdownHooks();
await app.listen(3001, "127.0.0.1");
