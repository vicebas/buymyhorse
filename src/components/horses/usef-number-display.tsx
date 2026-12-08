"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function UsefNumberDisplay({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-4 flex items-center gap-3 rounded-2xl bg-[color:var(--muted)] px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-[color:var(--foreground-soft)]">USEF Number</p>
        <p className="mt-1 truncate font-semibold text-[color:var(--foreground-strong)]">{value}</p>
      </div>
      <Button type="button" variant="outline" size="sm" aria-label={`Copy USEF Number ${value}`} onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }}>
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      </Button>
    </div>
  );
}
