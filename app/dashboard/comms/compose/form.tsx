"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { sendOutboundAction } from "../actions";
import { COMMS_CHANNEL_LABELS } from "@/lib/ui/enum-labels";

export function ComposeForm({ clients }: { clients: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [clientId, setClientId] = React.useState("");
  const [channel, setChannel] = React.useState<"email" | "whatsapp" | "phone_note">("email");
  const [subject, setSubject] = React.useState("");
  const [body, setBody] = React.useState("");

  function submit() {
    if (!clientId || !body.trim()) { toast.error("Pick client + write a body"); return; }
    if (channel === "email" && !subject.trim()) { toast.error("Email requires a subject"); return; }
    start(async () => {
      const res = await sendOutboundAction({ clientId, channel, subject: subject || null, body });
      if (res.ok) { toast.success(res.status === "queued" ? "Queued for delivery" : "Logged"); router.push("/dashboard/comms"); }
      else toast.error("Failed");
    });
  }
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">New message</h1>
      <div className="rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        Actual email / WhatsApp delivery is not yet enabled. Messages are logged; real channels ship in Phase 3.
      </div>
      <div>
        <Label>Client</Label>
        <Select value={clientId} onValueChange={setClientId}>
          <SelectTrigger><SelectValue placeholder="Pick client…" /></SelectTrigger>
          <SelectContent>{clients.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div>
        <Label>Channel</Label>
        <Select value={channel} onValueChange={(v) => setChannel(v as typeof channel)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{(["email", "whatsapp", "phone_note"] as const).map((c) => <SelectItem key={c} value={c}>{COMMS_CHANNEL_LABELS[c]}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {channel === "email" && (
        <div><Label>Subject</Label><Input value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
      )}
      <div>
        <Label>Body</Label>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={8} className="mt-1 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm" />
      </div>
      <Button onClick={submit} disabled={pending || !body.trim()}>{pending ? "Sending…" : "Send"}</Button>
    </div>
  );
}
