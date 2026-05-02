"use client";

import * as React from "react";
import { Link2, Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";

/**
 * "Share intake URL" — opens a dialog with the firm's public intake URL,
 * a copy-to-clipboard button, and a brief help blurb.
 *
 * The path is computed server-side from the firm slug; the absolute URL
 * is constructed client-side using window.location.origin so it works
 * across local-dev, preview, and production without needing an env var.
 */
export function IntakeUrlDialog({
  firmSlug, label = "Share intake URL", className,
}: {
  firmSlug: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [absoluteUrl, setAbsoluteUrl] = React.useState(`/intake/${firmSlug}`);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      setAbsoluteUrl(`${window.location.origin}/intake/${firmSlug}`);
    }
  }, [firmSlug]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(absoluteUrl);
      setCopied(true);
      toast.success("Intake URL copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className={className}>
          <Link2 className="mr-1 h-4 w-4" /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share intake URL</DialogTitle>
          <DialogDescription>
            Share this link in your bio, email signature, or with referral sources.
            Submissions arrive as new leads in this list.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          <Input
            readOnly
            value={absoluteUrl}
            className="font-mono text-xs"
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button
            onClick={copy}
            variant="outline"
            className="w-full"
          >
            {copied ? <><Check className="mr-1 h-4 w-4" />Copied</> : <><Copy className="mr-1 h-4 w-4" />Copy URL</>}
          </Button>
        </div>

        <DialogFooter>
          <Button onClick={() => setOpen(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
