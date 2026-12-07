import { Badge } from "@crm/ui/components/badge";
import { Paperclip } from "lucide-react";

export function AttachmentCount({ count }: { count: number | null }) {
	if (!count) return null;
	const label = `含 ${count} 个附件`;
	return (
		<Badge variant="secondary" role="img" aria-label={label} title={label}>
			<Paperclip aria-hidden="true" />
			{count}
		</Badge>
	);
}
