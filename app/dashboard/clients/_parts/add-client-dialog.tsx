"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { createClientAction } from "@/app/dashboard/clients/actions";

type Tier = "vip" | "standard" | "one_off" | "prospect";

const TIER_LABELS: Record<Tier, string> = {
  prospect: "Prospect",
  one_off: "One-off",
  standard: "Standard",
  vip: "VIP",
};

export function AddClientDialog({
  existingClients,
  canEditRelationshipNotes,
}: {
  existingClients: { id: string; name: string }[];
  canEditRelationshipNotes: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();

  // Form state
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [tier, setTier] = React.useState<Tier>("prospect");
  const [referredById, setReferredById] = React.useState("");
  const [referralSource, setReferralSource] = React.useState("");
  const [notesRelationship, setNotesRelationship] = React.useState("");
  const [pdpaConsent, setPdpaConsent] = React.useState(false);

  // Tier override defaults true when user picks a non-prospect tier explicitly.
  const tierOverride = tier !== "prospect";

  function reset() {
    setName(""); setEmail(""); setPhone(""); setAddress("");
    setTier("prospect"); setReferredById(""); setReferralSource("");
    setNotesRelationship(""); setPdpaConsent(false);
  }

  const canSubmit = name.trim().length > 0 && pdpaConsent && !pending;

  function submit() {
    startTransition(async () => {
      const r = await createClientAction({
        name, email, phone, address,
        tier, tierOverride,
        referredByClientId: referredById,
        referralSource,
        notesRelationship: canEditRelationshipNotes ? notesRelationship : "",
        pdpaConsent,
      });
      if ("ok" in r && r.ok) {
        toast.success(
          "referralWarning" in r && r.referralWarning
            ? `Client created (referral linkage skipped: ${r.referralWarning})`
            : "Client created",
        );
        reset();
        setOpen(false);
        router.refresh();
      } else {
        const msg = "error" in r
          ? (r.error === "permission_denied"
              ? "You don't have permission to create clients"
              : r.error)
          : "Could not create";
        toast.error(msg);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger asChild>
        <Button size="sm" className="bg-primary text-primary-foreground active:scale-[0.98] transition-transform duration-100">
          <Plus className="mr-1 h-4 w-4" /> Add client
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add client</DialogTitle>
          <DialogDescription>
            For existing relationships, inbound referrals, or pilot-firm onboarding —
            bypasses the lead → conversion path.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          <div>
            <Label className="text-xs" htmlFor="ac-name">Name <span className="text-destructive">*</span></Label>
            <Input id="ac-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoFocus />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs" htmlFor="ac-email">Email</Label>
              <Input id="ac-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs" htmlFor="ac-phone">Phone</Label>
              <Input id="ac-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+65 XXXX XXXX" />
            </div>
          </div>

          <div>
            <Label className="text-xs" htmlFor="ac-address">Address</Label>
            <textarea
              id="ac-address"
              className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
              rows={2} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={500}
            />
          </div>

          <div>
            <Label className="text-xs">Tier</Label>
            <Select value={tier} onValueChange={(v) => setTier(v as Tier)}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(["prospect", "one_off", "standard", "vip"] as Tier[]).map((t) => (
                  <SelectItem key={t} value={t}>{TIER_LABELS[t]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Tier is normally auto-derived from lifetime value. Picking a non-prospect tier sets the manual override.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Referred by (existing client)</Label>
              <Select value={referredById || "__none"} onValueChange={(v) => setReferredById(v === "__none" ? "" : v)}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">— None —</SelectItem>
                  {existingClients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs" htmlFor="ac-source">Referral source</Label>
              <Input
                id="ac-source"
                value={referralSource}
                onChange={(e) => setReferralSource(e.target.value)}
                placeholder="Web · Walk-in · Friend"
                maxLength={200}
              />
            </div>
          </div>

          {canEditRelationshipNotes && (
            <div>
              <Label className="text-xs" htmlFor="ac-notes">
                Relationship notes <span className="text-muted-foreground">(owner / senior only)</span>
              </Label>
              <textarea
                id="ac-notes"
                className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
                rows={3} value={notesRelationship} onChange={(e) => setNotesRelationship(e.target.value)} maxLength={2000}
              />
            </div>
          )}

          <label className="mt-1 flex items-start gap-2 rounded-md border bg-muted/30 p-3 text-xs">
            <Checkbox
              checked={pdpaConsent}
              onCheckedChange={(v) => setPdpaConsent(v === true)}
              className="mt-0.5"
            />
            <span>
              <span className="font-medium">PDPA consent</span> — Client has provided consent for
              personal data handling (name, contact details, project information). Required by
              Singapore PDPA before storing personal data.
            </span>
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
          <Button
            disabled={!canSubmit}
            onClick={submit}
            className="bg-primary text-primary-foreground active:scale-[0.98] transition-transform duration-100"
          >
            {pending ? "Creating…" : "Create client"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
