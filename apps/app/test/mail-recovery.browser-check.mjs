import { writeFileSync } from "node:fs";

const base = process.argv[2];
if (!base?.startsWith("http://127.0.0.1:"))
	throw new Error("Local fixture URL required");
let target;
const checks = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function proxy(path, body) {
	const response = await fetch(
		`http://localhost:3456/${path}`,
		body === undefined ? {} : { method: "POST", body },
	);
	const result = await response.json();
	if (result.error) throw new Error(JSON.stringify(result.error));
	return result;
}
async function evaluate(expression) {
	const result = await proxy(
		`eval?target=${target}`,
		`(async()=>{try{return {result:await(${expression})}}catch(error){return {error:String(error)}}})()`,
	);
	if (result.value?.error) throw new Error(result.value.error);
	return result.value?.result;
}
async function wait(expression) {
	for (let i = 0; i < 100; i++) {
		if (await evaluate(expression)) return;
		await sleep(150);
	}
	throw new Error(`Timeout: ${expression}`);
}
async function click(label, subject) {
	await evaluate(
		`(()=>{const scope=${subject ? `[...document.querySelectorAll('[role="alert"]')].find(el=>el.textContent.includes(${JSON.stringify(subject)}))` : "document"};const button=[...scope.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(label)});if(!button||button.disabled)throw Error('Unavailable button');button.click();return true})()`,
	);
}
async function assert(expression, label) {
	if (!(await evaluate(expression))) throw new Error(label);
	checks.push(label);
	console.log(`PASS ${label}`);
}
try {
	const page = await proxy("new", base);
	target = page.targetId ?? page.id;
	if (!target) throw new Error("No fixture target");
	await wait('!!document.querySelector("button")');
	await click("我的发送核对");
	await wait('document.body.innerText.includes("Unknown fixture")');
	await assert(
		'document.body.innerText.includes("yes@example.test") && document.body.innerText.includes("no@example.test")',
		"partial recipient outcomes are shown separately",
	);
	await click("查看发送快照", "Unknown fixture");
	await wait(
		'document.querySelector("textarea")?.value === "Unknown fixture frozen body"',
	);
	await assert(
		'document.querySelector("textarea").readOnly && !!document.querySelector("a[download]")',
		"frozen snapshot is read-only with an attachment link",
	);
	await evaluate(
		'(()=>{const dialogs=[...document.querySelectorAll("[role=dialog]")];const top=dialogs.at(-1);const button=[...top.querySelectorAll("button")].find(el=>el.textContent.trim()==="Close");if(!button)throw Error("Snapshot close missing");button.click();return true})()',
	);
	await wait('!document.querySelector("textarea")');
	await click("人工解锁为草稿", "Unknown fixture");
	await wait('!!document.querySelector("[role=alertdialog]")');
	await assert(
		'document.querySelector("[role=alertdialog]").textContent.includes("重复投递")',
		"unknown result requires an explicit duplicate-risk dialog",
	);
	await click("取消");
	await assert(
		'fetch("/probe").then(r=>r.json()).then(p=>p.drafts.find(d=>d.subject==="Unknown fixture").status==="SENDING")',
		"canceling risk confirmation leaves the draft locked",
	);
	await click("人工解锁为草稿", "Unknown fixture");
	await click("确认");
	await wait(
		'fetch("/probe").then(r=>r.json()).then(p=>p.drafts.find(d=>d.subject==="Unknown fixture").status==="DRAFT")',
	);
	await assert(
		'fetch("/probe").then(r=>r.json()).then(p=>p.smtpCalls===3)',
		"confirmed release does not submit SMTP again",
	);
	await click("为明确拒绝的收件人建立草稿", "Partial fixture");
	await wait('fetch("/probe").then(r=>r.json()).then(p=>p.drafts.length===4)');
	await assert(
		'fetch("/probe").then(r=>r.json()).then(p=>p.drafts.some(d=>d.subject==="Partial fixture"&&d.status==="DRAFT"&&d.to.length===1&&d.to[0].email==="no@example.test")&&p.smtpCalls===3)',
		"partial retry creates a draft only for rejected recipients without sending",
	);
	await click("确认所有收件人已被接受", "Confirm fixture");
	await click("确认");
	await wait('fetch("/probe").then(r=>r.json()).then(p=>p.recorded===1)');
	await assert(
		'fetch("/probe").then(r=>r.json()).then(p=>p.drafts.find(d=>d.subject==="Confirm fixture").status==="SENT"&&p.smtpCalls===3)',
		"owner confirmation records locally without resubmission",
	);
	await click("发送记录");
	await wait('document.body.innerText.includes("本人已确认（非 SMTP 回执）")');
	await assert(
		'document.body.innerText.includes("Unknown fixture") && document.body.innerText.includes("本人已确认（非 SMTP 回执）")',
		"history preserves released attempts and distinguishes owner confirmation from SMTP receipts",
	);
	console.log(JSON.stringify({ passed: checks.length, checks }));
} finally {
	if (process.argv[3])
		writeFileSync(
			process.argv[3],
			JSON.stringify({ passed: checks.length, checks }, null, 2),
		);
	if (target) {
		try {
			await evaluate('fetch("/shutdown",{method:"POST"}).then(r=>r.json())');
		} finally {
			await proxy(`close?target=${target}`);
		}
	}
}
