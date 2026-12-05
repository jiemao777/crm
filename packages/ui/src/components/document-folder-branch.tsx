"use client";

import type { ReactNode } from "react";
import { Button } from "./button";

export function DocumentFolderBranch({ name, selected, disabled, expanded, onSelect, onExpandedChange, children }: {
  name: string;
  selected: boolean;
  disabled: boolean;
  expanded: boolean;
  onSelect: () => void;
  onExpandedChange: (expanded: boolean) => void;
  children: ReactNode;
}) {
  return <li className="space-y-2">
    <div className="flex items-center gap-2">
      <Button variant="ghost" size="sm" disabled={disabled} aria-label={`${expanded ? "−" : "+"} ${name}`} aria-expanded={expanded} onClick={() => onExpandedChange(!expanded)}>{expanded ? "−" : "+"}</Button>
      <Button variant={selected ? "secondary" : "ghost"} disabled={disabled} aria-current={selected ? "location" : undefined} onClick={onSelect}>{name}</Button>
    </div>
    {expanded ? <div className="ml-4">{children}</div> : null}
  </li>;
}
