import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import {
	modelName,
	modelUrl,
	readLayoutModel,
	validModel,
} from "../agent/lib/layout-model-file";

const dir = resolve(
	process.env.PDF_LAYOUT_MODEL_DIR?.trim() ||
		join(import.meta.dir, "../.models"),
);
await mkdir(dir, { recursive: true });
if (!(await readLayoutModel(dir).catch(() => null))) {
	const res = await fetch(modelUrl, { signal: AbortSignal.timeout(120000) });
	if (!res.ok) throw new Error("模型下载失败 " + res.status);
	const bytes = new Uint8Array(await res.arrayBuffer());
	if (!validModel(bytes)) throw new Error("模型 SHA-256 校验失败");
	const tmp = join(dir, randomUUID() + ".tmp");
	try {
		await writeFile(tmp, bytes, { flag: "wx" });
		await rename(tmp, join(dir, modelName));
	} finally {
		await rm(tmp, { force: true });
	}
}
console.log(join(dir, modelName));
