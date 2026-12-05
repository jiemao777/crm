import {
	CustomerCellEditScope,
	CustomerCellEditTrigger,
} from "@crm/ui/components/customer-cell-edit";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";

function Fixture() {
	const [rows, setRows] = useState(0);
	const [edits, setEdits] = useState(0);
	const [menu, setMenu] = useState(false);
	const [dialog, setDialog] = useState(false);
	const [selected, setSelected] = useState(false);
	const pencil = useRef<HTMLButtonElement>(null);
	return (
		<main>
			<output aria-label="Row opens">{rows}</output>
			<output aria-label="Edit clicks">{edits}</output>
			<output aria-label="Selected">{String(selected)}</output>
			<fieldset
				className="group/customer-row flex gap-8 p-8"
				onClick={() => setRows((value) => value + 1)}
				onKeyDown={() => {}}
			>
				<CustomerCellEditScope>
					<CustomerCellEditTrigger
						label="Edit value"
						onClick={() => setEdits((value) => value + 1)}
					>
						Visible value
					</CustomerCellEditTrigger>
				</CustomerCellEditScope>
				<CustomerCellEditScope>
					<CustomerCellEditTrigger label="Cannot edit" disabled>
						Readonly value
					</CustomerCellEditTrigger>
				</CustomerCellEditScope>
				<CustomerCellEditScope>
					<DropdownMenu open={menu} onOpenChange={setMenu}>
						<DropdownMenuTrigger asChild>
							<CustomerCellEditTrigger ref={pencil} label="Edit menu">
								Menu value
							</CustomerCellEditTrigger>
						</DropdownMenuTrigger>
						<DropdownMenuContent>
							<DropdownMenuItem
								onSelect={() => {
									setSelected(true);
									setEdits((value) => value + 1);
								}}
							>
								Choose option
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</CustomerCellEditScope>
				<CustomerCellEditScope>
					<Dialog open={dialog} onOpenChange={setDialog}>
						<DialogTrigger asChild>
							<CustomerCellEditTrigger
								label="Edit dialog"
								onClick={() => setDialog(true)}
							>
								Dialog value
							</CustomerCellEditTrigger>
						</DialogTrigger>
						<DialogContent>
							<DialogTitle>Test dialog</DialogTitle>
							<DialogDescription>Portal propagation test</DialogDescription>
							<button
								type="button"
								onClick={() => setEdits((value) => value + 1)}
							>
								Save option
							</button>
						</DialogContent>
					</Dialog>
				</CustomerCellEditScope>
				<CustomerCellEditScope>
					<CustomerCellEditTrigger
						label="Edit empty"
						onClick={() => setEdits((value) => value + 1)}
					>
						—
					</CustomerCellEditTrigger>
				</CustomerCellEditScope>
			</fieldset>
		</main>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
createRoot(root).render(<Fixture />);
