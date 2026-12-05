"use client";

import "./payment-request-print.css";
import { useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { amountToChineseUppercase } from "./amount-uppercase";
import { money } from "./finance-ui";

export type PaymentPrintData = {
	companyName: string;
	requestNumber: string | null;
	applyDate: string | null;
	dueDate: string | null;
	applicantName: string | null;
	payee: string | null;
	contractReference: string | null;
	purchaserName: string | null;
	currency: string;
	amount: string;
	reason: string | null;
	notes: string | null;
	approverName: string | null;
};

const EMPTY = "—";
const dash = (value: string | null | undefined) =>
	value?.trim() ? value : EMPTY;

function printDate(value: string | null | undefined) {
	if (!value) return EMPTY;
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
	return match ? `${match[1]}/${Number(match[2])}/${Number(match[3])}` : value;
}

function Cell({
	label,
	value,
	span = 1,
	strong,
}: {
	label: string;
	value: string;
	span?: number;
	strong?: boolean;
}) {
	return (
		<td colSpan={span}>
			<span className="payment-print-label">{label}：</span>
			<span style={strong ? { fontWeight: 600 } : undefined}>{value}</span>
		</td>
	);
}

export function PaymentPrintSheetView({ data }: { data: PaymentPrintData }) {
	return (
		<div>
			<p style={{ fontSize: 10, color: "#52525b" }}>{data.companyName}</p>
			<h1 className="payment-print-title">请款书</h1>
			<p style={{ textAlign: "right", fontSize: 11 }}>
				编号：{data.requestNumber ?? "（保存后由系统生成）"}
			</p>
			<table className="payment-print-table">
				<tbody>
					<tr>
						<Cell label="申请日期" value={printDate(data.applyDate)} />
						<Cell label="要求付款日期" value={printDate(data.dueDate)} />
						<Cell label="申请人" value={dash(data.applicantName)} />
					</tr>
					<tr>
						<Cell label="收款单位" value={dash(data.payee)} span={3} />
					</tr>
					<tr>
						<Cell
							label="关联合同号"
							value={dash(data.contractReference)}
							span={2}
						/>
						<Cell label="采购人" value={dash(data.purchaserName)} />
					</tr>
					<tr>
						<Cell label="币种" value={data.currency} />
						<Cell
							label="付款金额"
							value={data.amount ? money(data.amount) : EMPTY}
							span={2}
							strong
						/>
					</tr>
					<tr>
						<td colSpan={3} style={{ verticalAlign: "top" }}>
							<div className="payment-print-label">付款原因：</div>
							<div style={{ minHeight: 56, whiteSpace: "pre-wrap" }}>
								{dash(data.reason)}
							</div>
						</td>
					</tr>
					<tr>
						<Cell
							label="大写"
							value={amountToChineseUppercase(data.amount) || EMPTY}
							span={3}
						/>
					</tr>
					{data.notes?.trim() ? (
						<tr>
							<td colSpan={3}>
								<span className="payment-print-label">备注：</span>
								<span style={{ whiteSpace: "pre-wrap" }}>{data.notes}</span>
							</td>
						</tr>
					) : null}
				</tbody>
			</table>
			<div className="payment-print-sign">
				<span>审核人：</span>
				<span>{data.approverName ?? ""}</span>
			</div>
		</div>
	);
}

export function usePaymentPrint() {
	const [data, setData] = useState<PaymentPrintData | null>(null);
	return {
		data,
		print(next: PaymentPrintData) {
			flushSync(() => setData(next));
			window.print();
		},
	};
}

export function PaymentPrintSheet({ data }: { data: PaymentPrintData | null }) {
	if (!data || typeof document === "undefined") return null;
	return createPortal(
		<div data-print-sheet="ready">
			<PaymentPrintSheetView data={data} />
		</div>,
		document.body,
	);
}
