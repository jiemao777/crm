"use client";

import { Button } from "@crm/ui/components/button";
import { Calendar } from "@crm/ui/components/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@crm/ui/components/popover";
import { formatDay, fromDay, toDay } from "@crm/ui/lib/format";
import { useState } from "react";
import { enUS, zhCN, zhTW } from "react-day-picker/locale";

export function DateRangePicker({ id, from, through, onChange, disabled = false, locale = "en-US", placeholder = "Select date range", clearLabel = "Clear", doneLabel = "Done" }: {
 id?: string;
 from?: string;
 through?: string;
 onChange: (range: { from: string; through: string }) => void;
 disabled?: boolean;
 locale?: "en-US" | "zh-CN" | "zh-TW";
 placeholder?: string;
 clearLabel?: string;
 doneLabel?: string;
}) {
 const [open, setOpen] = useState(false);
 const start = fromDay(from);
 const end = fromDay(through);
 return <Popover open={open && !disabled} onOpenChange={setOpen}>
  <PopoverTrigger asChild><Button id={id} type="button" variant="outline" className="w-full" disabled={disabled}>{start || end ? `${start ? formatDay(from, locale) : "…"} – ${end ? formatDay(through, locale) : "…"}` : placeholder}</Button></PopoverTrigger>
  <PopoverContent size="fit" align="start">
   <Calendar mode="range" numberOfMonths={2} weekStartsOn={1} locale={locale === "zh-CN" ? zhCN : locale === "zh-TW" ? zhTW : enUS} selected={start ? { from: start, to: end } : undefined} defaultMonth={start ?? end} captionLayout="dropdown" startMonth={new Date(1900, 0)} endMonth={new Date(2100, 11)} onSelect={(range) => onChange({ from: range?.from ? toDay(range.from) : "", through: range?.to ? toDay(range.to) : "" })} autoFocus />
   <Button type="button" variant="ghost" onClick={() => onChange({ from: "", through: "" })}>{clearLabel}</Button>
   <Button type="button" variant="outline" onClick={() => setOpen(false)}>{doneLabel}</Button>
  </PopoverContent>
 </Popover>;
}
