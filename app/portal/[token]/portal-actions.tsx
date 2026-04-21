"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { commentAction, requestChangesAction, acceptAction, signAction } from "./actions";

export function PortalActions({ token, status, firmName }: { token: string; status: "sent" | "accepted" | "rejected" | "expired"; firmName: string }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [body, setBody] = React.useState("");
  const [signName, setSignName] = React.useState("");

  function doComment() {
    if (!body.trim()) return;
    startTransition(async () => {
      const res = await commentAction(token, body.trim());
      if (res.ok) { toast.success("Comment sent"); setBody(""); router.refresh(); }
      else toast.error("Comment failed", { description: (res as { code: string }).code });
    });
  }
  function doChanges() {
    if (!body.trim()) return;
    startTransition(async () => {
      const res = await requestChangesAction(token, body.trim());
      if (res.ok) { toast.success("Change request sent"); setBody(""); router.refresh(); }
      else toast.error("Failed", { description: (res as { code: string }).code });
    });
  }
  function doAccept() {
    startTransition(async () => {
      const res = await acceptAction(token);
      if (res.ok) { toast.success("Quote accepted"); router.refresh(); }
      else if (res.code === "already_accepted") toast.info("Already accepted");
      else toast.error("Accept failed", { description: res.code });
    });
  }
  function doSign() {
    if (!signName.trim()) return;
    startTransition(async () => {
      const res = await signAction(token, signName.trim());
      if (res.ok) { toast.success("Contract signed"); router.refresh(); }
      else toast.error("Signing failed", { description: (res as { code: string }).code });
    });
  }

  return (
    <section className="space-y-4 rounded-lg border bg-card p-5">
      <h2 className="text-sm font-semibold uppercase text-muted-foreground">Respond to {firmName}</h2>
      <div className="space-y-2">
        <label className="text-sm font-medium">Your message</label>
        <textarea
          className="h-24 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Comment or request changes…"
          disabled={pending}
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={doComment} disabled={pending || !body.trim()}>Send comment</Button>
          <Button variant="outline" onClick={doChanges} disabled={pending || !body.trim()}>Request changes</Button>
        </div>
      </div>
      {status === "sent" && (
        <div className="space-y-2 rounded-md border border-green-600/40 bg-green-50 p-3">
          <div className="text-sm font-medium text-green-900">Ready to proceed?</div>
          <Button onClick={doAccept} disabled={pending}>{pending ? "Accepting…" : "Accept quote"}</Button>
        </div>
      )}
      {status === "accepted" && (
        <div className="space-y-2 rounded-md border bg-muted/30 p-3">
          <div className="text-sm font-medium">Sign your contract</div>
          <div className="flex gap-2">
            <Input placeholder="Your full name" value={signName} onChange={(e) => setSignName(e.target.value)} />
            <Button onClick={doSign} disabled={pending || !signName.trim()}>Sign</Button>
          </div>
        </div>
      )}
    </section>
  );
}
