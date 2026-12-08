import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { PdfRemoval } from "@crm/db/pdf-tools-contracts";

export function renderRemovalPreview(
	bytes: Uint8Array,
	page: number,
	removals: PdfRemoval[],
	timeout = 10_000,
) {
	const worker = join(
		import.meta.dir,
		import.meta.path.endsWith(".ts")
			? "removal-preview-worker.ts"
			: "removal-preview-worker.js",
	);
	return new Promise<string | null>((resolve) => {
		const child = execFile(
			process.execPath,
			[worker],
			{
				timeout,
				killSignal: "SIGKILL",
				maxBuffer: 4 * 1024 * 1024,
				encoding: "buffer",
				windowsHide: true,
			},
			(error, png) => {
				resolve(
					!error &&
						png.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
						? "data:image/png;base64," + png.toString("base64")
						: null,
				);
			},
		);
		child.stdin?.on("error", () => {});
		child.stdin?.write(JSON.stringify({ page, removals }) + "\n");
		child.stdin?.end(bytes);
	});
}

export class RemovalPreviews {
	private readonly cache = new Map<string, string>();
	private readonly pending = new Map<string, Promise<string | null>>();
	private size = 0;

	get(
		fileId: string,
		sha256: string,
		page: number,
		removals: PdfRemoval[],
		bytes: Uint8Array,
	) {
		if (removals.length > 100) return null;
		const operations = removals.map(({ id, ...content }) => content);
		const hash = createHash("sha256")
			.update(JSON.stringify(operations))
			.digest("hex");
		const key = [fileId, sha256, page, hash].join(":");
		const cached = this.cache.get(key) ?? this.pending.get(key);
		if (cached) return cached;
		if (this.pending.size >= 4) return null;
		const result = renderRemovalPreview(bytes, page, removals)
			.then((url) => {
				if (!url) return null;
				while (
					this.cache.size >= 32 ||
					this.size + url.length > 24 * 1024 * 1024
				) {
					const oldest = this.cache.keys().next().value!;
					this.size -= this.cache.get(oldest)!.length;
					this.cache.delete(oldest);
				}
				this.cache.set(key, url);
				this.size += url.length;
				return url;
			})
			.finally(() => this.pending.delete(key));
		this.pending.set(key, result);
		return result;
	}
}
