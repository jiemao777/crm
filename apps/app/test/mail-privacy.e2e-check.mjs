import fs from "node:fs";

const directory = process.argv[2];
if (!directory) throw new Error("Pass the isolated full-app fixture directory");
const fixture = JSON.parse(
	fs.readFileSync(`${directory}/fixture.json`, "utf8"),
);
const pages = JSON.parse(fs.readFileSync(`${directory}/pages.json`, "utf8"));
const owner = pages.find((page) => page.actor === "owner")?.targetId;
const viewer = pages.find((page) => page.actor === "viewer")?.targetId;
if (!owner || !viewer)
	throw new Error("Two isolated browser contexts are required");
const origin = "http://127.0.0.1:43180";
const checks = [];

async function proxy(path, body) {
	const response = await fetch(`http://localhost:3456/${path}`, {
		method: "POST",
		body,
		signal: AbortSignal.timeout(60000),
	});
	const result = await response.json();
	if (result.error) throw new Error(String(result.error));
	return result;
}

async function evaluate(target, expression) {
	const wrapped = `(async()=>{try{return {testValue:await(${expression})}}catch(error){return {testError:String(error)}}})()`;
	const result = (await proxy(`eval?target=${target}`, wrapped)).value;
	if (result?.testError) throw new Error(result.testError);
	return result?.testValue;
}

async function navigate(target, path) {
	await proxy(`navigate?target=${target}`, `${origin}${path}`);
}

async function waitFor(target, expression, timeout = 30000) {
	const until = Date.now() + timeout;
	while (Date.now() < until) {
		if (await evaluate(target, expression)) return;
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	throw new Error(`Timed out: ${expression}`);
}

function check(condition, label) {
	if (!condition) throw new Error(label);
	checks.push(label);
	console.log(`PASS ${label}`);
}

async function clickText(target, text, selector = "button") {
	await waitFor(
		target,
		`(()=>{const node=[...document.querySelectorAll(${JSON.stringify(selector)})].find(node=>node.textContent.trim()===${JSON.stringify(text)});return !!node && Object.keys(node).some(key=>key.startsWith('__reactProps'))})()`,
	);
	await evaluate(
		target,
		`(()=>{const button=[...document.querySelectorAll(${JSON.stringify(selector)})].find(node=>node.textContent.trim()===${JSON.stringify(text)});if(!button||button.disabled)throw Error('Unavailable control');button.click();return true})()`,
	);
}

await navigate(owner, "/crm/mail?folder=all");
await navigate(viewer, "/crm/mail?folder=all");
await waitFor(owner, 'document.body.innerText.includes("OWNER_VISIBLE_ONLY")');
await waitFor(
	viewer,
	'document.body.innerText.includes("VIEWER_PRIVATE_ONLY")',
);
await evaluate(
	owner,
	`fetch('/api/trpc/mailSharing.revoke',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({recipientId:${JSON.stringify(fixture.viewer)}})}).then(r=>{if(!r.ok && r.status!==404)throw Error('Fixture reset failed: '+r.status);return true})`,
);
check(
	await evaluate(
		owner,
		'!document.body.innerText.includes("VIEWER_PRIVATE_ONLY")',
	),
	"owner sees retained mail without connecting a provider",
);
check(
	await evaluate(
		viewer,
		'!document.body.innerText.includes("OWNER_VISIBLE_ONLY")',
	),
	"administrator mailbox does not reveal another owner's mail",
);
await navigate(owner, `/crm/mail?folder=all&thread=${fixture.threads[2]}`);
await waitFor(owner, 'document.body.innerText.includes("owner-only-body")');
check(
	await evaluate(
		owner,
		'!document.body.innerText.includes("viewer-only-body") && !document.body.innerText.includes("cached-hidden-title")',
	),
	"mixed thread detail hides inaccessible body and cached subject",
);
const attachmentPath = await evaluate(
	owner,
	'document.querySelector("a[download]").getAttribute("href")',
);
let attachment = await evaluate(
	owner,
	`fetch(${JSON.stringify(attachmentPath)}).then(async r=>({status:r.status,text:await r.text()}))`,
);
check(
	attachment.status === 200 && attachment.text === "fixture",
	"owner downloads fixture through the authenticated attachment route",
);
attachment = await evaluate(
	viewer,
	`fetch(${JSON.stringify(attachmentPath)}).then(r=>r.status)`,
);
check(
	attachment === 403 || attachment === 404,
	"administrator cannot download another owner's attachment before sharing",
);
const timelineInput = encodeURIComponent(
	JSON.stringify({ companyId: fixture.companyId, limit: 20, filter: "all" }),
);
const timeline = await evaluate(
	owner,
	`fetch('/api/trpc/activities.timeline?input=${timelineInput}').then(async r=>({status:r.status,text:await r.text()}))`,
);
check(
	timeline.status === 200 &&
		!timeline.text.includes("viewer-only-body") &&
		!timeline.text.includes("cached-hidden-body"),
	"authenticated customer timeline filters private projections",
);
await navigate(owner, "/crm/settings/connections");
await waitFor(
	owner,
	'(()=>{const heading=[...document.querySelectorAll("[data-slot=card-title]")].find(node=>node.textContent==="Mailbox sharing");const picker=heading?.closest("[data-slot=card]")?.querySelector("button[role=combobox]");return !!picker && Object.keys(picker).some(key=>key.startsWith("__reactProps"))})()',
);
await evaluate(
	owner,
	'(()=>{const heading=[...document.querySelectorAll("[data-slot=card-title]")].find(node=>node.textContent==="Mailbox sharing");const picker=heading?.closest("[data-slot=card]")?.querySelector("button[role=combobox]");if(!picker)throw Error("Mailbox recipient picker missing");picker.click();return true})()',
);
await waitFor(owner, '!!document.querySelector("[role=option]")');
await evaluate(
	owner,
	`(()=>{const option=[...document.querySelectorAll('[role=option]')].find(node=>node.textContent.includes(${JSON.stringify(`${fixture.viewer}@example.test`)}));if(!option)throw Error('Fixture recipient missing');option.click();return true})()`,
);
await clickText(owner, "Grant read access");
await waitFor(owner, '!!document.querySelector("[role=alertdialog]")');
await clickText(owner, "Grant read access", "[role=alertdialog] button");
await waitFor(owner, 'document.body.innerText.includes("Revoke access")');
await waitFor(
	viewer,
	'!![...document.querySelectorAll("header nav button")].find(node=>node.textContent.trim().startsWith("Filters"))',
);
await evaluate(
	viewer,
	'(()=>{const button=[...document.querySelectorAll("header nav button")].find(node=>node.textContent.trim().startsWith("Filters"));button.focus();button.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",code:"Enter",bubbles:true}));return true})()',
);
await clickText(viewer, "Shared with me", '[role="menuitemradio"]');
await waitFor(viewer, 'location.search.includes("scope=shared")');
await waitFor(viewer, 'document.body.innerText.includes("OWNER_VISIBLE_ONLY")');
check(
	await evaluate(viewer, 'location.search.includes("scope=shared")'),
	"shared mailbox scope works without the recipient connecting a provider",
);
await navigate(
	viewer,
	`/crm/mail?folder=all&scope=shared&thread=${fixture.threads[0]}`,
);
await waitFor(viewer, 'document.body.innerText.includes("owner-only-body")');
check(
	await evaluate(
		viewer,
		'document.body.innerText.includes("Shared mail: read-only access")',
	),
	"shared thread renders read-only controls",
);
const sharedAttachment = await evaluate(
	viewer,
	'document.querySelector("a[download]").getAttribute("href")',
);
attachment = await evaluate(
	viewer,
	`fetch(${JSON.stringify(sharedAttachment)}).then(async r=>({status:r.status,text:await r.text()}))`,
);
check(
	attachment.status === 200 && attachment.text === "fixture",
	"explicit sharing permits authenticated attachment download",
);
await clickText(owner, "Revoke access");
await waitFor(owner, '!document.body.innerText.includes("Revoke access")');
attachment = await evaluate(
	viewer,
	`fetch(${JSON.stringify(sharedAttachment)}).then(r=>r.status)`,
);
check(
	attachment === 403 || attachment === 404,
	"revocation immediately denies new attachment requests",
);
await waitFor(
	viewer,
	'!document.body.innerText.includes("owner-only-body") && !document.body.innerText.includes("OWNER_VISIBLE_ONLY")',
	45000,
);
check(
	true,
	"polling removes the revoked thread body and list entry without reloading the page",
);
console.log(JSON.stringify({ passed: checks.length, checks }));
