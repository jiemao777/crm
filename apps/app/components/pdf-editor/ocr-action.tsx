import { Button } from "@crm/ui/components/button";

export function OcrAction({
	available,
	onOpen,
	label,
}: {
	available?: boolean;
	onOpen: () => void;
	label: string;
}) {
	return available ? (
		<Button variant="ghost" size="sm" onClick={onOpen}>
			{label}
		</Button>
	) : null;
}
