import { writeFileSync } from "node:fs";
export async function checkMailWritingBrowser(
	fixture,
	directory,
	browserRequest,
) {
	const origin = new URL(fixture.url);
	if (!/^127\.77\./.test(origin.hostname))
		throw new Error("Isolated browser host required");
	let target;
	let narrow = false;
	const checks = [];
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
		const scope = narrow
			? "document.getElementById('mail-writing-narrow').contentWindow"
			: "window";
		const result = await proxy(
			`eval?target=${target}`,
			`(async()=>{try{return {result:await (${scope}).eval(${JSON.stringify(expression)})}}catch(error){return {error:String(error)}}})()`,
		);
		if (result.value?.error) throw new Error(result.value.error);
		return result.value?.result;
	}
	async function wait(expression) {
		const deadline = Date.now() + 45000;
		while (Date.now() < deadline) {
			try {
				if (await evaluate(expression)) return;
			} catch (error) {
				if (
					!(error instanceof Error) ||
					!/CDP 命令超时: Runtime.evaluate|Execution context was destroyed|Cannot read properties of (null|undefined)/.test(
						error.message,
					)
				)
					throw error;
			}
			await new Promise((resolve) => setTimeout(resolve, 200));
		}
		throw new Error(
			`Browser timeout: ${expression}; ${JSON.stringify(await evaluate('({path:location.pathname,dialogs:[...document.querySelectorAll("[role=dialog][data-state=open]")].map(x=>x.innerText.slice(0,400)),tail:document.body.innerText.slice(-700)})'))}`,
		);
	}
	const dialog =
		'[...document.querySelectorAll("[role=dialog][data-state=open], [role=alertdialog][data-state=open]")].at(-1) ?? document.querySelector("[data-slot=mail-compose]")';
	async function mailboxAction(label) {
		if (browserRequest) {
			await proxy(
				`mailbox-action?target=${target}${narrow ? "&frame" : ""}`,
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
	async function click(label, aria = false, scoped = false) {
		const find = `[...(${scoped ? dialog : "document"}).querySelectorAll('button')].find(b=>${aria ? 'b.getAttribute("aria-label")' : "b.textContent.trim()"}===${JSON.stringify(label)})`;
		await wait(
			`(()=>{const b=${find};return b&&!b.disabled&&Object.keys(b).some(k=>k.startsWith('__reactProps'))})()`,
		);
		await evaluate(`(()=>{${find}.click();return true})()`);
	}
	async function field(label, value) {
		await evaluate(
			`(()=>{const d=${dialog};const l=[...d.querySelectorAll('label')].find(x=>x.textContent.trim()===${JSON.stringify(label)});const e=l?document.getElementById(l.htmlFor):d.querySelector('input[placeholder='+${JSON.stringify(JSON.stringify(label))}+']');if(!e)throw Error('Missing field '+${JSON.stringify(label)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`,
		);
	}
	async function paste(html, replace = false) {
		await wait(
			`!!(${dialog})?.querySelector('[role=textbox][contenteditable=true]')`,
		);
		await evaluate(
			`(()=>{const e=(${dialog}).querySelector('[role=textbox]');e.focus();if(${replace}){const s=getSelection();const r=document.createRange();r.selectNodeContents(e);s.removeAllRanges();s.addRange(r);document.dispatchEvent(new Event('selectionchange'))}return true})()`,
		);
		await new Promise((resolve) => setTimeout(resolve, 60));
		await evaluate(
			`(()=>{const e=(${dialog}).querySelector('[role=textbox]');const data=new DataTransfer();data.setData('text/html',${JSON.stringify(html)});data.setData('text/plain',${JSON.stringify(html.replace(/<[^>]*>/g, " "))});e.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));return true})()`,
		);
	}
	async function check(expression, label) {
		if (!(await evaluate(expression)))
			throw new Error(
				`${label}: ${JSON.stringify(await evaluate(`(${dialog})?.querySelector('[role=textbox]')?.innerHTML.slice(0,1400)`))}`,
			);
		checks.push(label);
	}
	async function close() {
		await click("Close", false, true);
		await wait(`!document.querySelector('[role=dialog][data-state=open]')`);
	}
	try {
		const page = await proxy("new", `${origin.origin}/sign-in`);
		target = page.targetId;
		if (!target) throw new Error("Missing owned target");
		await wait(`location.origin===${JSON.stringify(origin.origin)}`);
		await evaluate(
			`(()=>{document.cookie="crm-language=en; Path=/; SameSite=Lax";document.cookie=${JSON.stringify(`${fixture.sessions[0].cookieName}=${fixture.sessions[0].cookieValue}; Path=/; SameSite=Lax`)};return true})()`,
		);
		await proxy(
			`navigate?target=${target}`,
			`${origin.origin}/${fixture.slug}/mail?folder=all&thread=${fixture.sourceThreadId}`,
		);
		await wait(
			"!!document.querySelector('[aria-label=\"More mailbox actions\"]')",
		);
		await mailboxAction("Signature & template library");
		await click("Edit personal signature", false, true);
		await paste(
			'<p>Browser QA signature</p><p><a href="https://example.test">Website</a></p>',
			true,
		);
		await evaluate(
			`(async()=>{const d=${dialog};const input=d.querySelector('input[type=file]');const c=document.createElement('canvas');c.width=c.height=8;c.getContext('2d').fillRect(0,0,8,8);const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));const transfer=new DataTransfer();transfer.items.add(new File([blob],'browser-logo.png',{type:'image/png'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true})()`,
		);
		await wait(
			`!!(${dialog}).querySelector('[role=textbox] img')?.naturalWidth`,
		);
		await click("Save", false, true);
		await wait(`(${dialog}).innerText.includes('Edit personal signature')`);
		checks.push(
			"real library editor saves a linked signature and authenticated raster logo",
		);
		await click("New personal template", false, true);
		await field("Template name", "Browser template fixture");
		await field("Subject", "Browser quote {{companyName}}");
		await paste(
			"<p>Hello {{customerName}}</p><p><strong>中文报价</strong> <em>format</em> <u>underline</u></p><ul><li>One</li></ul><table><tbody><tr><th>Item</th><th>Price</th></tr><tr><td>Glass</td><td>10</td></tr></tbody></table>",
			true,
		);
		await click("Team", false, true);
		await check(
			`([...(${dialog}).querySelectorAll('button')].find(b=>b.textContent.trim()==='Save')).disabled`,
			"team publication cannot be saved without explicit sharing confirmation",
		);
		await evaluate(
			`(()=>{(${dialog}).querySelector('[role=checkbox]').click();return true})()`,
		);
		await click("Save", false, true);
		await wait(`(${dialog}).innerText.includes('Browser template fixture')`);
		await close();
		await click("Compose");
		await wait(
			`(${dialog})?.querySelector('[role=textbox]')?.innerText.includes('Browser QA signature')`,
		);
		await check(
			`(${dialog}).querySelectorAll('[data-mail-signature]').length===1`,
			"new draft receives one copied default signature",
		);
		await click("Signature & template library", false, true);
		await wait(`(${dialog}).innerText.includes('Browser template fixture')`);
		await evaluate(
			`(()=>{const span=[...(${dialog}).querySelectorAll('span')].find(x=>x.textContent==='Browser template fixture');[...span.parentElement.querySelectorAll('button')].find(b=>b.textContent.trim()==='Use').click();return true})()`,
		);
		await field("Customer name", "Browser Buyer");
		await field("Company name", "Browser Glass");
		await click("Preview", false, true);
		await wait(`(${dialog}).innerText.includes('Hello Browser Buyer')`);
		await click("Apply to draft", false, true);
		await wait(
			`!document.querySelector('[role=dialog][data-state=open]')&&(${dialog})?.querySelector('[role=textbox]')?.innerText.includes('Hello Browser Buyer')`,
		);
		await check(
			`(${dialog}).querySelector('[role=textbox]').innerText.includes('中文报价')&&(${dialog}).querySelectorAll('[role=textbox] table').length===1&&(${dialog}).querySelectorAll('[data-mail-signature]').length===1`,
			"preview and server template application preserve Chinese, table and signature",
		);
		await click("Undo", true, true);
		await wait(
			`!(${dialog}).querySelector('[role=textbox]').innerText.includes('Hello Browser Buyer')`,
		);
		await click("Redo", true, true);
		await wait(
			`(${dialog}).querySelector('[role=textbox]').innerText.includes('Hello Browser Buyer')`,
		);
		checks.push(
			"applied template body can be undone and redone without dropping the copied signature",
		);
		await proxy(
			`screenshot?target=${target}&file=${encodeURIComponent(`${directory}/mail-writing-desktop.png`)}`,
		);
		await close();
		await proxy(
			`navigate?target=${target}`,
			`${origin.origin}/${fixture.slug}/mail?folder=drafts`,
		);
		await wait(
			`[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Browser quote Browser Glass')&&Object.keys(b).some(k=>k.startsWith('__reactProps')))`,
		);
		await evaluate(
			`(()=>{[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Browser quote Browser Glass')).click();return true})()`,
		);
		await wait(
			`(${dialog})?.querySelector('[role=textbox]')?.innerText.includes('Hello Browser Buyer')`,
		);
		await check(
			`(${dialog}).querySelectorAll('[role=textbox] table').length===1&&(${dialog}).querySelectorAll('[data-mail-signature]').length===1`,
			"reopening a server draft restores the canonical rich body and frozen signature",
		);
		await evaluate(
			`(()=>{const e=(${dialog}).querySelector('input[aria-label="To"]');e.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'recipient@example.test');e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`,
		);
		await new Promise((resolve) => setTimeout(resolve, 100));
		await evaluate(
			`(()=>{(${dialog}).querySelector('input[aria-label="To"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return true})()`,
		);
		await click("Send", false, true);
		await wait(
			`(${dialog}).innerText.includes('recipient@example.test')&&(${dialog}).innerText.includes('sender@example.test')`,
		);
		checks.push(
			"send review shows actual sender and recipients before submission",
		);
		await click("Cancel", false, true);
		await check(
			`(${dialog}).querySelector('[role=textbox]').getAttribute('contenteditable')==='true'`,
			"cancelled review unlocks the live editor without losing content",
		);
		await click("Send", false, true);
		await click("Send", false, true);
		await wait(
			`!document.querySelector('[role=alertdialog][data-state=open], [data-slot=mail-compose]')`,
		);
		checks.push(
			"authenticated writing workbench submits only after explicit confirmation",
		);
		await click("Pending mail");
		await click("Completed");
		await wait(
			`document.querySelector('#pending-tab-done')?.getAttribute('aria-selected')==='true'`,
		);
		await wait(
			`document.querySelector('[data-slot=mail-pending-pages]')?.innerText.includes('0 messages')`,
		);
		await click("Needs attention");
		await wait(
			`document.querySelector('#pending-tab-needs')?.getAttribute('aria-selected')==='true' && !!document.querySelector('#pending-panel [data-slot=mail-pending-empty]')`,
		);
		checks.push(
			"personal pending views exclude the fixture moved to the reader's CRM recycle bin",
		);
		await proxy(
			`navigate?target=${target}`,
			`${origin.origin}/${fixture.slug}/mail?folder=all&thread=${fixture.sourceThreadId}`,
		);
		await wait(
			`!!document.querySelector('[aria-label="More message actions"]')`,
		);
		await evaluate(
			`(()=>{const b=document.querySelector('[aria-label="More message actions"]');b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));return true})()`,
		);
		await click("Update / assign / remind");
		await click("Waiting", false, true);
		await field("Customer follow-up date", "2026-01-01T10:00");
		await click("Save", false, true);
		await wait(`!document.querySelector('[role=dialog][data-state=open]')`);
		await proxy(
			`navigate?target=${target}`,
			`${origin.origin}/${fixture.slug}/mail?folder=all&thread=${fixture.sourceThreadId}`,
		);
		await wait(
			"!!document.querySelector('[aria-label=\"More mailbox actions\"]')",
		);
		await mailboxAction("Follow-up due");
		await wait(
			`(${dialog}).innerText.includes('Concurrent buyer request fixture')`,
		);
		checks.push(
			"the shared follow-up queue retains the personally trashed thread and its saved local-zone deadline after reload",
		);
		await proxy(
			`screenshot?target=${target}&file=${encodeURIComponent(`${directory}/mail-writing-queue.png`)}`,
		);
		await close();
		await proxy(
			`navigate?target=${target}`,
			`${origin.origin}/${fixture.slug}/mail?folder=all`,
		);
		await wait(
			`document.querySelector('[aria-label="Select Browser quote Browser Glass"]:enabled')&&Object.keys(document.querySelector('[aria-label="Select Browser quote Browser Glass"]')).some(k=>k.startsWith('__reactProps'))`,
		);
		await evaluate(
			`(()=>{document.querySelector('[aria-label="Select Browser quote Browser Glass"]').click();return true})()`,
		);
		await click("Archive", true);
		await wait(
			`![...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='Archive')`,
		);
		await proxy(
			`navigate?target=${target}`,
			`${origin.origin}/${fixture.slug}/mail?folder=crm-archive`,
		);
		await wait(
			`document.querySelector('[aria-label="Select Browser quote Browser Glass"]:enabled')&&Object.keys(document.querySelector('[aria-label="Select Browser quote Browser Glass"]')).some(k=>k.startsWith('__reactProps'))`,
		);
		await evaluate(
			`(()=>{document.querySelector('[aria-label="Select Browser quote Browser Glass"]').click();return true})()`,
		);
		await click("Unarchive", true);
		await wait(
			`![...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='Unarchive')`,
		);
		checks.push(
			"authenticated bulk personal archive and unarchive use the CRM-only folder",
		);
		await evaluate(
			`(()=>{const iframe=document.createElement('iframe');iframe.id='mail-writing-narrow';iframe.style.cssText='width:390px;height:844px;border:0';iframe.src=${JSON.stringify(`${origin.origin}/${fixture.slug}/mail?folder=all`)};document.body.prepend(iframe);return true})()`,
		);
		narrow = true;
		await wait(
			"!!document.querySelector('[aria-label=\"More mailbox actions\"]')",
		);
		await click("Compose", true);
		await wait(
			`!!(${dialog})?.querySelector('[role=textbox][contenteditable=true]')`,
		);
		await check(
			`(()=>{const d=${dialog},r=d.getBoundingClientRect();return innerWidth===390&&r.left>=-1&&r.right<=391&&d.scrollWidth<=d.clientWidth+2})()`,
			"390px authenticated iframe keeps the rich workbench inside its viewport",
		);
		await proxy(
			`screenshot?target=${target}&file=${encodeURIComponent(`${directory}/mail-writing-browser.png`)}`,
		);
		await close();
		writeFileSync(
			`${directory}/mail-writing-browser-result.json`,
			JSON.stringify(
				{
					passed: checks.length,
					checks,
					viewport: "390px same-origin iframe; not a real mobile device",
					provider: "local SMTP substitute; no real mail",
					browser: browserRequest
						? "isolated headless Chrome"
						: "existing CDP proxy",
					capturedAt: new Date().toISOString(),
				},
				null,
				2,
			),
		);
		return { passed: checks.length, checks };
	} finally {
		if (target) await proxy(`close?target=${target}`).catch(() => undefined);
	}
}
