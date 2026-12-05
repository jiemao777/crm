const url = new URL(process.argv[2] ?? "");
if (url.hostname !== "127.0.0.1" || url.protocol !== "http:")
	throw new Error("Use the isolated local browser fixture URL");
const targets = [];
const checks = [];

async function proxy(path, body) {
	const response = await fetch(
		`http://localhost:3456/${path}`,
		body === undefined ? undefined : { method: "POST", body },
	);
	const result = await response.json();
	if (result.error) throw new Error(String(result.error));
	return result;
}

async function evaluate(target, code) {
	return (await proxy(`eval?target=${target}`, code)).value;
}

async function waitFor(target, code) {
	for (let attempt = 0; attempt < 50; attempt++) {
		if (await evaluate(target, code)) return;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(`Browser condition timed out: ${code}`);
}

function check(condition, label) {
	if (!condition) throw new Error(label);
	checks.push(label);
}

let owner;
try {
	owner = (await proxy("new", url.toString())).targetId;
	targets.push(owner);
	const viewerUrl = new URL(url);
	viewerUrl.searchParams.set("actor", "viewer");
	const viewer = (await proxy("new", viewerUrl.toString())).targetId;
	targets.push(viewer);
	await waitFor(owner, '!!document.querySelector("button[role=combobox]")');
	await waitFor(viewer, '!!document.querySelector("button[role=combobox]")');
	let state = await evaluate(viewer, 'fetch("/probe").then(r=>r.json())');
	check(
		state.sharedThreads === 0 && !state.canRead && !state.attachment,
		"private before grant",
	);
	check(
		await evaluate(
			owner,
			'[...document.querySelectorAll("button")].find(b=>b.textContent==="授予只读访问")?.disabled',
		),
		"grant disabled until recipient selected",
	);
	await proxy(`click?target=${owner}`, "button[role=combobox]");
	await waitFor(owner, '!!document.querySelector("[role=option]")');
	await proxy(`click?target=${owner}`, "[role=option]");
	await evaluate(
		owner,
		'(()=>{[...document.querySelectorAll("button")].find(b=>b.textContent==="授予只读访问").click();return true})()',
	);
	await waitFor(owner, '!!document.querySelector("[role=alertdialog]")');
	check(
		await evaluate(
			owner,
			'document.querySelector("[role=alertdialog]").textContent.includes("不包括草稿")',
		),
		"confirmation describes the sharing boundary",
	);
	state = await evaluate(viewer, 'fetch("/probe").then(r=>r.json())');
	check(!state.canRead, "opening confirmation does not grant access");
	await evaluate(
		owner,
		'(()=>{[...document.querySelectorAll("[role=alertdialog] button")].find(b=>b.textContent==="授予只读访问").click();return true})()',
	);
	await waitFor(
		owner,
		'[...document.querySelectorAll("button")].some(b=>b.textContent==="撤销共享")',
	);
	state = await evaluate(viewer, 'fetch("/probe").then(r=>r.json())');
	check(
		state.sharedThreads === 1 &&
			state.canRead &&
			state.attachment &&
			state.canManage === false,
		"confirmed share grants read-only messages and attachments",
	);
	await evaluate(
		owner,
		'(()=>{[...document.querySelectorAll("button")].find(b=>b.textContent==="撤销共享").click();return true})()',
	);
	await waitFor(owner, '!!document.querySelector("[role=alertdialog]")');
	check(
		await evaluate(
			owner,
			'(()=>{const text=document.querySelector("[role=alertdialog]").textContent;return ["阅读", "附件下载", "代发"].every(value=>text.includes(value))})()',
		),
		"revocation confirmation describes reading, download and sending permissions",
	);
	state = await evaluate(viewer, 'fetch("/probe").then(r=>r.json())');
	check(state.canRead, "opening revocation confirmation retains access");
	await evaluate(
		owner,
		'(()=>{[...document.querySelectorAll("[role=alertdialog] button")].find(b=>b.textContent==="取消").click();return true})()',
	);
	await waitFor(owner, '!document.querySelector("[role=alertdialog]")');
	state = await evaluate(viewer, 'fetch("/probe").then(r=>r.json())');
	check(
		state.canRead && state.attachment,
		"cancelling revocation retains access",
	);
	await evaluate(
		owner,
		'(()=>{[...document.querySelectorAll("button")].find(b=>b.textContent==="撤销共享").click();return true})()',
	);
	await waitFor(owner, '!!document.querySelector("[role=alertdialog]")');
	await evaluate(
		owner,
		'(()=>{[...document.querySelectorAll("[role=alertdialog] button")].find(b=>b.textContent==="撤销共享").click();return true})()',
	);
	await waitFor(
		owner,
		'document.body.textContent.includes("你尚未向任何同事共享邮箱")',
	);
	state = await evaluate(viewer, 'fetch("/probe").then(r=>r.json())');
	check(
		state.sharedThreads === 0 && !state.canRead && !state.attachment,
		"revocation blocks the already-open viewer on its next request",
	);
	console.log(JSON.stringify({ passed: checks.length, checks }));
} finally {
	if (owner) {
		try {
			await evaluate(
				owner,
				'fetch("/shutdown",{method:"POST"}).then(r=>r.json())',
			);
		} catch (error) {
			console.error("Fixture cleanup needs attention", String(error));
		}
	}
	for (const target of targets) await proxy(`close?target=${target}`);
}
