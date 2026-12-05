import { writeFileSync } from "node:fs";

const base = process.argv[2];
if (!base?.startsWith("http://127.0.0.1:"))
	throw new Error("Local fixture URL required");
const targets = [];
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
async function evaluate(target, expression) {
	const result = await proxy(
		`eval?target=${target}`,
		`(async()=>{try{return {result:await(${expression})}}catch(error){return {error:String(error)}}})()`,
	);
	if (result.value?.error) throw new Error(result.value.error);
	return result.value?.result;
}
async function waitFor(target, expression) {
	for (let i = 0; i < 100; i++) {
		if (await evaluate(target, expression)) return;
		await sleep(150);
	}
	throw new Error(`Timed out: ${expression}`);
}
async function click(target, label, scope = "document") {
	await evaluate(
		target,
		`(()=>{const root=${scope};const button=[...root.querySelectorAll('button')].find(node=>node.textContent.trim()===${JSON.stringify(label)});if(!button||button.disabled)throw Error('Button unavailable: '+${JSON.stringify(label)});button.click();return true})()`,
	);
}
async function editBody(target, text) {
	await evaluate(
		target,
		`(()=>{const el=document.querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(text)});el.dispatchEvent(new Event('input',{bubbles:true}));return true})()`,
	);
}
async function probe(target) {
	return evaluate(target, 'fetch("/probe").then(r=>r.json())');
}
async function assert(target, expression, label) {
	if (!(await evaluate(target, expression))) throw new Error(label);
	checks.push(label);
	console.log(`PASS ${label}`);
}
try {
	for (let i = 0; i < 2; i++) {
		const page = await proxy("new", base);
		const target = page.targetId ?? page.id;
		if (!target) throw new Error(JSON.stringify(page));
		targets.push(target);
		await waitFor(
			target,
			'!!document.querySelector("button") && !document.querySelector("button").disabled',
		);
		await click(target, "Open fixture");
		await waitFor(target, '!!document.querySelector("textarea")');
	}
	const [a, b] = targets;
	await waitFor(a, 'fetch("/probe").then(r=>r.json()).then(p=>p.saveCalls>=2)');
	await editBody(a, "Window A saved body");
	await waitFor(
		a,
		'fetch("/probe").then(r=>r.json()).then(p=>p.draft.body==="Window A saved body")',
	);
	await editBody(b, "Window B unsaved body");
	await waitFor(
		b,
		'document.body.innerText.includes("保存失败，已暂停自动保存")',
	);
	await assert(
		b,
		'document.querySelector("textarea").value==="Window B unsaved body"',
		"conflict preserves the losing window's text",
	);
	const before = await probe(b);
	await click(b, "关闭");
	await sleep(250);
	await assert(
		b,
		'!!document.querySelector("textarea") && document.querySelector("textarea").value==="Window B unsaved body"',
		"failed save prevents ordinary dialog close",
	);
	await editBody(b, "Window B latest local body");
	await sleep(750);
	if ((await probe(b)).saveCalls !== before.saveCalls)
		throw new Error("Paused autosave made a request");
	checks.push("paused autosave does not submit later local edits");
	await click(b, "重试保存");
	await waitFor(
		b,
		`fetch('/probe').then(r=>r.json()).then(p=>p.saveCalls===${before.saveCalls + 1})`,
	);
	await assert(
		b,
		'fetch("/probe").then(r=>r.json()).then(p=>p.draft.body==="Window A saved body")',
		"explicit retry does not adopt a remote version or overwrite the winner",
	);
	await evaluate(
		b,
		'(()=>{Object.defineProperty(navigator.clipboard,"writeText",{configurable:true,value:async value=>{window.__copiedDraft=value}});return true})()',
	);
	await click(b, "复制当前内容（不含附件文件）");
	await assert(
		b,
		'JSON.parse(window.__copiedDraft).body==="Window B latest local body"',
		"copy button supplies current local content to the clipboard adapter",
	);
	await click(b, "放弃本窗口修改");
	await waitFor(b, '!!document.querySelector("[role=alertdialog]")');
	await click(b, "取消", 'document.querySelector("[role=alertdialog]")');
	await assert(
		b,
		'document.querySelector("textarea").value==="Window B latest local body"',
		"cancelling local discard retains the editor",
	);
	await click(b, "放弃本窗口修改");
	await click(
		b,
		"放弃本窗口修改",
		'document.querySelector("[role=alertdialog]")',
	);
	await waitFor(b, '!document.querySelector("textarea")');
	await assert(
		b,
		'fetch("/probe").then(r=>r.json()).then(p=>p.deleteCalls===0 && p.draft.body==="Window A saved body")',
		"confirmed local discard does not delete or overwrite the server draft",
	);
	await click(b, "Open fixture");
	await waitFor(b, '!!document.querySelector("textarea")');
	await assert(
		b,
		'document.querySelector("textarea").value==="Window A saved body"',
		"reopening uses the refreshed server content",
	);
	await evaluate(
		b,
		'fetch("/control",{method:"POST",body:JSON.stringify({failSave:true})}).then(r=>r.json())',
	);
	await editBody(b, "Recovered local body");
	await waitFor(b, 'document.body.innerText.includes("Injected save failure")');
	await evaluate(
		b,
		'fetch("/control",{method:"POST",body:JSON.stringify({failSave:false})}).then(r=>r.json())',
	);
	await click(b, "重试保存");
	await waitFor(
		b,
		'fetch("/probe").then(r=>r.json()).then(p=>p.draft.body==="Recovered local body")',
	);
	await waitFor(
		b,
		'!document.body.innerText.includes("保存失败，已暂停自动保存")',
	);
	await assert(
		b,
		'!document.body.innerText.includes("保存失败，已暂停自动保存")',
		"explicit retry recovers a transient save failure",
	);
	await click(b, "关闭");
	await waitFor(b, '!document.querySelector("textarea")');
	checks.push("successful close waits for save and dismisses the dialog");
	await click(b, "Open fixture");
	await evaluate(
		a,
		'fetch("/api/trpc/google.addDraftAttachment",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({draftId:document.getElementById("root").dataset.draft,filename:"other-window.txt",contentBase64:"YQ=="})}).then(async r=>{if(!r.ok)throw Error(await r.text());return true})',
	);
	await click(b, "发送");
	await waitFor(b, 'document.body.innerText.includes("attachments changed")');
	await assert(
		b,
		'fetch("/probe").then(r=>r.json()).then(p=>p.smtpCalls===0 && p.draft.status==="DRAFT")',
		"unseen attachment changes stop sending before SMTP",
	);
	console.log(JSON.stringify({ passed: checks.length, checks }));
} catch (error) {
	for (const target of targets) {
		try {
			console.log(
				"DIAGNOSTIC " +
					JSON.stringify(
						await evaluate(
							target,
							'({text:document.body.innerText.slice(-2500),body:document.querySelector("textarea")?.value})',
						),
					),
			);
		} catch {}
	}
	throw error;
} finally {
	if (targets[0]) {
		try {
			await evaluate(
				targets[0],
				'fetch("/shutdown",{method:"POST"}).then(r=>r.json())',
			);
		} catch {}
	}
	for (const target of targets) {
		try {
			await proxy(`close?target=${target}`);
		} catch {}
	}
	if (process.argv[3])
		writeFileSync(process.argv[3], JSON.stringify({ checks }, null, 2));
}
