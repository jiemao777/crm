import { MAX_MAIL_IMAGE_WIDTH } from "@crm/db/mail-content";
import type { NodeViewRendererProps } from "@tiptap/core";
import type { NodeView } from "@tiptap/pm/view";

export function createMailImageNodeView({
	node,
	getPos,
	editor,
	imageUrl,
	resizeLabel,
}: Pick<NodeViewRendererProps, "node" | "getPos" | "editor"> & {
	imageUrl: (assetId: string) => string;
	resizeLabel: string;
}): NodeView {
	const wrapper = document.createElement("span");
	wrapper.className = "mail-editor-image-resize";
	wrapper.contentEditable = "false";
	const image = document.createElement("img");
	image.draggable = false;
	const handle = document.createElement("button");
	handle.type = "button";
	handle.className = "mail-editor-image-resize-handle";
	handle.setAttribute("aria-label", resizeLabel);
	handle.title = resizeLabel;
	wrapper.append(image, handle);

	function renderImage() {
		const { assetId, alt, width } = node.attrs;
		const src = imageUrl(assetId);
		if (image.getAttribute("src") !== src) image.src = src;
		image.dataset.mailAsset = assetId;
		image.alt = alt ?? "";
		if (width) image.width = width;
		else image.removeAttribute("width");
	}
	renderImage();

	function clampWidth(width: number) {
		return Math.min(
			MAX_MAIL_IMAGE_WIDTH,
			wrapper.parentElement?.clientWidth || MAX_MAIL_IMAGE_WIDTH,
			Math.max(32, Math.round(width)),
		);
	}
	function saveWidth(width: number) {
		if (!editor.isEditable || node.attrs.width === width) return;
		const pos = getPos();
		if (pos !== undefined && editor.state.doc.nodeAt(pos) === node)
			editor.view.dispatch(
				editor.state.tr.setNodeAttribute(pos, "width", width),
			);
	}

	let drag: { id: number; x: number; width: number } | null = null;
	handle.onpointerdown = (event) => {
		if (drag || event.button !== 0 || !editor.isEditable) return;
		event.preventDefault();
		handle.setPointerCapture(event.pointerId);
		drag = {
			id: event.pointerId,
			x: event.clientX,
			width: image.getBoundingClientRect().width,
		};
		wrapper.dataset.resizing = "";
	};
	handle.onpointermove = (event) => {
		if (drag?.id === event.pointerId && editor.isEditable)
			image.width = clampWidth(drag.width + event.clientX - drag.x);
	};
	function finish(event: PointerEvent) {
		if (!drag || drag.id !== event.pointerId) return;
		const { width, x } = drag;
		drag = null;
		delete wrapper.dataset.resizing;
		if (event.type === "pointerup" && event.clientX !== x)
			saveWidth(clampWidth(width + event.clientX - x));
		renderImage();
	}
	handle.onpointerup = finish;
	handle.onpointercancel = finish;
	handle.onlostpointercapture = finish;
	handle.onkeydown = (event) => {
		if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
		event.preventDefault();
		const step = event.shiftKey ? 50 : 10;
		saveWidth(
			clampWidth(
				image.getBoundingClientRect().width +
					(event.key === "ArrowRight" ? step : -step),
			),
		);
	};

	return {
		dom: wrapper,
		update(next) {
			if (next.type !== node.type) return false;
			node = next;
			renderImage();
			return true;
		},
		stopEvent: (event) => event.target === handle,
		ignoreMutation: () => true,
		selectNode() {
			wrapper.dataset.selected = "true";
		},
		deselectNode() {
			delete wrapper.dataset.selected;
		},
	};
}
