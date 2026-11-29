"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { QRCodeSVG } from "qrcode.react";
import { cn } from "@/lib/utils";
import { SITE_URL } from "@/lib/constants";

interface ShareButtonProps {
  gameTitle: string;
  slug: string;
  compact?: boolean;
  className?: string;
}

/**
 * Share a game by its canonical URL. The link is always built from the slug,
 * never from location.href: webview address bars (WeChat/QQ) carry tracking
 * junk (?use_xbridge3=...) and pasted-share residues that would otherwise be
 * copied or handed to the share sheet verbatim.
 *
 * Browsers with the Web Share API get the system sheet. WeChat and most
 * in-app webviews do not expose it (and AbortError means the visitor
 * dismissed the sheet), so they fall through to the popover — QR code plus a
 * copyable link is the WeChat-friendly path: scan, or long-press the QR to
 * recognize it.
 */
export function ShareButton({ gameTitle, slug, compact = false, className }: ShareButtonProps) {
  const shareUrl = `${SITE_URL}/game/${slug}`;
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked in webviews; the popover still shows the
      // URL as selectable text for long-press copying.
    }
  }, [shareUrl]);

  const share = useCallback(async () => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: gameTitle, url: shareUrl });
        return;
      } catch (error) {
        if ((error as DOMException)?.name === "AbortError") return;
        // Sheet refused (unsupported target): fall through to the popover.
      }
    }
    setOpen(true);
  }, [gameTitle, shareUrl]);

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Anchor asChild>
        <button
          type="button"
          aria-label={`Share ${gameTitle}`}
          aria-expanded={open}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void share();
          }}
          className={cn(
            compact
              ? "grid h-7 w-7 place-items-center rounded-lg border bg-slate-950/85 text-slate-300 transition-colors hover:border-primary/40 hover:text-primary"
              : "inline-flex h-10 items-center justify-center gap-2 rounded-xl border bg-card px-4 text-sm font-bold transition hover:border-primary/30 hover:text-primary",
            open && "border-primary/40 text-primary",
            className,
          )}
        >
          <Share2 className="h-4 w-4" />
          {!compact && "Share"}
        </button>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={8}
          className="z-50 w-72 rounded-xl border bg-card p-4 shadow-lg outline-none"
        >
          <p className="text-sm font-bold">Share “{gameTitle}”</p>
          <div className="mt-3 flex items-start gap-3">
            <div className="shrink-0 rounded-lg bg-white p-1.5">
              <QRCodeSVG value={shareUrl} size={104} />
            </div>
            <div className="min-w-0 space-y-2 text-xs text-muted-foreground">
              <p>Scan to play on your phone. In WeChat, long-press the QR code to recognize it.</p>
              <p className="select-all break-all font-mono text-[11px] leading-snug">{shareUrl}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void copy()}
            className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border bg-muted text-sm font-bold transition hover:border-primary/30 hover:text-primary"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy link"}
          </button>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
