import { useRef } from "react";

export function useDialogReturnFocus() {
	const ref = useRef<HTMLElement | null>(null);

	function rememberTrigger(trigger: HTMLElement) {
		ref.current = trigger;
	}

	function restoreFocus(event: Event) {
		const trigger = ref.current;
		ref.current = null;
		if (!trigger?.isConnected) return;
		event.preventDefault();
		trigger.focus();
	}

	return { rememberTrigger, restoreFocus };
}
