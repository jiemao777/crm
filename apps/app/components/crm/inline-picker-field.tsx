"use client";

import { EditableValue, RecordField } from "@crm/ui/components/editable-value";
import { type ReactNode, useId, useRef, useState } from "react";

export function InlinePickerField({
	label,
	value,
	disabled = false,
	disabledReason,
	saving = false,
	children,
}: {
	label: string;
	value: ReactNode;
	disabled?: boolean;
	disabledReason?: string;
	saving?: boolean;
	children: (props: {
		id: string;
		finish: (restoreFocus?: boolean) => void;
	}) => ReactNode;
}) {
	const id = useId();
	const [editing, setEditing] = useState(false);
	const restoreFocus = useRef(false);
	return (
		<RecordField label={label} id={id}>
			{editing && !disabled ? (
				children({
					id,
					finish: (restore = false) => {
						restoreFocus.current = restore;
						setEditing(false);
					},
				})
			) : (
				<EditableValue
					ref={(node) => {
						if (node && restoreFocus.current) {
							restoreFocus.current = false;
							node.focus();
						}
					}}
					id={id}
					label={label}
					value={value}
					readOnly={disabled}
					reason={disabledReason}
					saving={saving}
					onEdit={() => setEditing(true)}
				/>
			)}
		</RecordField>
	);
}
