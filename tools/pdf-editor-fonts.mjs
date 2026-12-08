import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
const dir = resolve(process.argv[2] ?? ".scratch/pangoo-local-runtime/fonts");
const revision = "1179807583d55291a13604e30b6affd988d08bb4";
const source =
	"https://raw.githubusercontent.com/google/fonts/" + revision + "/ofl/";
const manifest = [
	[
		"notosanssc",
		"NotoSansSC[wght].ttf",
		"a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da",
	],
	[
		"notoserifsc",
		"NotoSerifSC[wght].ttf",
		"050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9",
	],
	[
		"arimo",
		"Arimo[wght].ttf",
		"e43898b143ec826ac8cb4034816458a7047fbe0836558de2a1f8c6223ae3e0ca",
	],
	[
		"tinos",
		"Tinos-Regular.ttf",
		"60a0e8ef0c04dd5dd69ffe91025fa2ae5836cbd35600a82ba031977557e2cb61",
	],
	[
		"tinos",
		"Tinos-Bold.ttf",
		"393269dbab8899f938db19783eca5eac92eb431f7ae0ab45b8349ca895f1a06b",
	],
];
const licenses = [
	[
		"notosanssc",
		"1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9",
	],
	[
		"notoserifsc",
		"5e0da210fb04058a8c0087985d2d456b931c2579811a49655721d3cf0c36b6d6",
	],
	["arimo", "11cce536cd2f3864d767003af5dcd739e2e15818cf2279b6175edeadd3960992"],
	["tinos", "cb3382d4643e8b02c12e322c220a3c76a5020d667e4fd4e7c75e744cca6caa6b"],
];
const files = [
	...manifest.map(([folder, name, sha]) => ({
		name,
		sha,
		url: source + folder + "/" + encodeURIComponent(name),
	})),
	...licenses.map(([folder, sha]) => ({
		name: folder + "-OFL.txt",
		sha,
		url:
			folder === "tinos"
				? "https://raw.githubusercontent.com/googlefonts/tinos/3b4482a99b80ea5fc75f187b1be3120a3f5905b3/OFL.txt"
				: source + folder + "/OFL.txt",
	})),
];
const digest = (data) => createHash("sha256").update(data).digest("hex");
await mkdir(dir, { recursive: true });
for (const { name, sha, url } of files) {
	const path = join(dir, name);
	if (
		await readFile(path).then(
			(data) => digest(data) === sha,
			() => false,
		)
	)
		continue;
	const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
	if (!res.ok) throw Error(name + " 下载失败 " + res.status);
	const data = Buffer.from(await res.arrayBuffer());
	if (digest(data) !== sha) throw Error(name + " SHA-256 校验失败");
	const tmp = path + "." + randomUUID() + ".tmp";
	try {
		await writeFile(tmp, data, { flag: "wx" });
		await rename(tmp, path);
	} finally {
		await rm(tmp, { force: true });
	}
}
console.log("PDF 字体已校验 " + dir);
