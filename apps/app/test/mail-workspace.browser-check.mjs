import { writeFileSync } from "node:fs";

export async function checkMailWorkspaceBrowser(
	fixture,
	outputDirectory,
	browserRequest,
) {
	const origin = new URL(fixture.url);
	if (!/^127\.77\./.test(origin.hostname))
		throw new Error("Browser verification needs an isolated loopback host");
	const targetIds = [];
	const checks = [];
	const captureWarnings = [];
	let clipboardResult;
	let target;
	let frame = false;
	async function proxy(path, body) {
		if (browserRequest) return browserRequest(path, body);
		const response = await fetch(
			`http://localhost:3456/${path}`,
			body === undefined ? {} : { method: "POST", body },
		);
		const result = await response.json();
		if (result.error) throw new Error(result.error);
		return result;
	}
	async function evaluate(expression) {
		const scope = frame
			? "document.querySelector('iframe').contentWindow"
			: "window";
		const result = await proxy(
			`eval?target=${target}`,
			`(async()=>{try{const context=${scope};return {result:await context.eval(${JSON.stringify(expression)})}}catch(error){return {error:String(error)}}})()`,
		);
		if (result.value?.error) throw new Error(result.value.error);
		return result.value?.result;
	}
	async function wait(expression) {
		for (let i = 0; i < 160; i++) {
			if (await evaluate(expression)) return;
			await new Promise((resolve) => setTimeout(resolve, 200));
		}
		throw new Error(
			`Browser condition timed out: ${expression}; dialogs=${JSON.stringify(await evaluate('[...document.querySelectorAll("[role=dialog]")].map(d=>({state:d.getAttribute("data-state"),text:d.textContent.slice(0,180)}))'))}; page=${JSON.stringify(await evaluate('({areas:[...document.querySelectorAll("textarea")].map(t=>t.value),tail:document.body.innerText.slice(-650)})'))}`,
		);
	}
	async function mailboxAction(label) {
		if (browserRequest) {
			await proxy(
				`mailbox-action?target=${target}${frame ? "&frame" : ""}`,
				label,
			);
			return;
		}
		const trigger = `document.querySelector('[aria-label="More mailbox actions"]')`;
		await wait(`!!(${trigger})`);
		await evaluate(
			`(()=>{const b=${trigger};b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));return true})()`,
		);
		const item = `[...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent.trim()===${JSON.stringify(label)})`;
		await wait(`!!(${item})`);
		await evaluate(
			`(()=>{const action=${item};action.focus();action.click();return true})()`,
		);
	}
	async function click(label) {
		await wait(
			`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)});return b&&!b.disabled&&Object.keys(b).some(k=>k.startsWith('__reactProps'))})()`,
		);
		await evaluate(
			`(()=>{[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}).click();return true})()`,
		);
	}
	async function check(expression, label) {
		if (!(await evaluate(expression))) throw new Error(label);
		checks.push(label);
	}
	async function closeDialog() {
		await evaluate(
			'(()=>{const dialogs=[...document.querySelectorAll("[role=dialog][data-state=open]")];[...dialogs.at(-1).querySelectorAll("button")].find(b=>b.textContent.trim()==="Close").click();return true})()',
		);
	}
	try {
		const paused = await fetch(`${fixture.apiUrl}/fixture/pause-sync`, {
			method: "POST",
			headers: { "x-fixture-token": fixture.token },
		});
		if (!paused.ok) throw new Error("Failed to pause the synthetic mailbox");
		const page = await proxy("new", `${origin.origin}/sign-in`);
		target = page.targetId;
		if (!target) throw new Error("Missing owned browser target");
		targetIds.push(target);
		await wait(`window.location.origin===${JSON.stringify(origin.origin)}`);
		await evaluate(
			`(()=>{document.cookie="crm-language=en; Path=/; SameSite=Lax";document.cookie=${JSON.stringify(`${fixture.sessions[0].cookieName}=${fixture.sessions[0].cookieValue}; Path=/; SameSite=Lax`)};return true})()`,
		);
		await proxy(
			`navigate?target=${target}`,
			`${origin.origin}/${fixture.slug}/mail?folder=all`,
		);
		await wait(
			"!!document.querySelector('[aria-label=\"More mailbox actions\"]')",
		);
		await mailboxAction("My submission recovery");
		await click("Submission history");
		await wait(
			'[...document.querySelectorAll("[role=dialog]")].some(d=>d.textContent.includes("HTTP binary fixture")&&d.textContent.includes("Accepted and recorded in CRM"))',
		);
		await check(
			'document.body.innerText.includes("Accepted and recorded in CRM")',
			"authenticated recovery history hydrates with persisted acceptance",
		);
		await evaluate(
			'(()=>{const card=[...document.querySelectorAll("[role=alert]")].find(card=>card.textContent.includes("HTTP binary fixture"));[...card.querySelectorAll("button")].find(b=>b.textContent.trim()==="View submission snapshot").click();return true})()',
		);
		await wait('!!document.querySelector("textarea[readonly]")');
		await check(
			'!!document.querySelector("a[download]")',
			"full application snapshot exposes private attachment download links",
		);
		await check(
			'document.activeElement.closest("[role=dialog][data-state=open]") !== null',
			"opened snapshot keeps keyboard focus inside an active dialog",
		);
		await closeDialog();
		await wait('!document.querySelector("textarea[readonly]")');
		await closeDialog();
		await wait('!document.querySelector("[role=dialog][data-state=open]")');
		await mailboxAction("Sync status");
		await wait(
			'document.querySelector("[role=dialog][data-state=open]")?.textContent.includes("sender@example.test")',
		);
		await check(
			'document.querySelector("[role=dialog][data-state=open]").textContent.includes("Last successful sync batch")',
			"sync health reads the actual authenticated provider status",
		);
		await wait(
			'document.querySelector("[role=dialog][data-state=open]").textContent.includes("Mailbox history changed or expired")',
		);
		await check(
			'document.querySelector("[role=dialog][data-state=open]").textContent.includes("Sync is paused")',
			"UID continuity loss is visible without silently resetting sync",
		);
		await check(
			`[...document.querySelector('[role=dialog][data-state=open]').querySelectorAll('button')].find(b=>b.textContent.trim()==="Refresh")?.disabled === true`,
			"a mailbox requiring reconnection cannot be refreshed from the health dialog",
		);
		const foreground = await evaluate(
			`(async()=>{const r=await fetch('/api/trpc/mailAccounts.syncForeground',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Foreground sync request failed');return (await r.json()).result.data})()`,
		);
		if (
			foreground.synced.length ||
			!foreground.failed.some((row) =>
				row.error.includes("Mailbox history changed"),
			)
		)
			throw new Error("Foreground sync did not preserve the paused mailbox");

		await check(
			'!document.body.innerText.includes("Mail refreshed.")',
			"an incomplete refresh does not announce success",
		);
		await wait(
			'document.querySelector("[role=dialog][data-state=open]").textContent.includes("Mailbox history changed or expired")',
		);
		const probe = await (
			await fetch(`${fixture.apiUrl}/fixture/probe`, {
				headers: { "x-fixture-token": fixture.token },
			})
		).json();
		if (probe.folder.uidValidity !== "100" || probe.folder.lastUid !== 23)
			throw new Error("Refresh incorrectly reset the paused folder cursor");
		checks.push("refresh preserves the paused UID cursor");
		if (outputDirectory) {
			try {
				await proxy(
					`screenshot?target=${target}&file=${encodeURIComponent(`${outputDirectory}/mail-workspace-desktop.png`)}`,
				);
			} catch (error) {
				captureWarnings.push(String(error));
			}
		}
		await closeDialog();
		await wait('!document.querySelector("[role=dialog][data-state=open]")');
		await proxy(
			`navigate?target=${target}`,
			`${origin.origin}/${fixture.slug}/mail?folder=drafts`,
		);
		await wait(
			'[...document.querySelectorAll("button")].some(b=>b.textContent.includes("HTTP concurrent fixture")&&Object.keys(b).some(k=>k.startsWith("__reactProps")))',
		);
		await evaluate(
			'(()=>{[...document.querySelectorAll("button")].find(b=>b.textContent.includes("HTTP concurrent fixture")).click();return true})()',
		);
		await wait(
			'document.querySelector(".ProseMirror")?.innerText.trim()==="Window A"',
		);
		await evaluate(
			`(async()=>{
				for(let attempt=0;attempt<4;attempt++){
					const drafts=await (await fetch('/api/trpc/google.drafts')).json();
					const draft=drafts.result.data.find(row=>row.subject==='HTTP concurrent fixture');
					const response=await fetch('/api/trpc/google.saveDraft',{
						method:'POST',headers:{'content-type':'application/json'},
						body:JSON.stringify({draftId:draft.id,expectedContentVersion:draft.contentVersion,to:draft.to,cc:draft.cc,bcc:draft.bcc,subject:draft.subject,body:'Remote browser change',editorDocument:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Remote browser change'}]}]}})
					});
					if(response.ok)return true;
					if(response.status!==409)throw Error('Remote draft save failed: '+response.status);
				}
				throw Error('Remote editor could not obtain the current draft version');
			})()`,
		);
		await evaluate(
			'(()=>{const editor=document.querySelector(".ProseMirror");editor.focus();const range=document.createRange();range.selectNodeContents(editor);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);return document.execCommand("insertText",false,"Browser unsaved fixture")})()',
		);
		await wait(
			'document.body.innerText.includes("Saving failed and autosave is paused")',
		);
		await check(
			'document.querySelector(".ProseMirror")?.innerText.trim()==="Browser unsaved fixture"',
			"full app conflict retains unsaved browser content",
		);
		await click("Copy local content (not attachment files)");
		await wait(
			'document.body.innerText.includes("Copy failed.") || document.body.innerText.includes("Local draft content copied")',
		);
		clipboardResult = await evaluate(
			'document.body.innerText.includes("Local draft content copied") ? "native write succeeded" : "native permission unavailable; manual-copy recovery shown"',
		);
		await check(
			'document.querySelector(".ProseMirror")?.innerText.trim()==="Browser unsaved fixture"',
			"native clipboard result never discards the local draft",
		);
		await click("Discard local edits");
		await wait('!!document.querySelector("[role=alertdialog]")');
		await evaluate(
			'(()=>{const d=document.querySelector("[role=alertdialog]");[...d.querySelectorAll("button")].find(b=>b.textContent.trim()==="Discard local edits").click();return true})()',
		);
		await wait('!document.querySelector(".ProseMirror")');
		await evaluate(
			`(()=>{const iframe=document.createElement('iframe');iframe.width='390';iframe.height='844';iframe.style.border='0';iframe.src=${JSON.stringify(`${origin.origin}/${fixture.slug}/mail?folder=all`)};document.body.replaceChildren(iframe);return true})()`,
		);
		frame = true;
		await wait(
			"!!document.querySelector('[aria-label=\"More mailbox actions\"]')",
		);
		await check(
			"document.documentElement.scrollWidth <= window.innerWidth + 1",
			"390px application viewport has no page-level horizontal overflow",
		);
		await mailboxAction("My submission recovery");
		await wait('!!document.querySelector("[role=dialog]")');
		await check(
			'(()=>{const r=document.querySelector("[role=dialog]").getBoundingClientRect();return r.left>=0&&r.right<=window.innerWidth+1})()',
			"narrow recovery dialog stays within the viewport",
		);
		await check(
			"window.innerWidth===390",
			"narrow checks use an actual iframe browsing viewport",
		);
		if (outputDirectory) {
			try {
				await proxy(
					`screenshot?target=${target}&file=${encodeURIComponent(`${outputDirectory}/mail-workspace-mobile.png`)}`,
				);
			} catch (error) {
				captureWarnings.push(String(error));
			}
			writeFileSync(
				`${outputDirectory}/mail-workspace-browser-result.json`,
				JSON.stringify(
					{ passed: checks.length, checks, clipboardResult, captureWarnings },
					null,
					2,
				),
			);
		}
		return { passed: checks.length, checks, clipboardResult, captureWarnings };
	} finally {
		for (const id of targetIds) await proxy(`close?target=${id}`);
	}
}
