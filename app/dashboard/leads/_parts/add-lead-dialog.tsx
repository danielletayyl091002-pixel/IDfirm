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
import { createLeadAction } from "@/app/dashboard/leads/actions";
import {
  PROPERTY_CATEGORIES, HDB_SUBTYPES, HDB_ROOM_TYPES, categoryLabels, isHDB,
} from "@/lib/property/classification";
import { BUDGET_BANDS, TIMELINES } from "@/lib/validation/lead";
import type { PropertyCategory, HdbSubtype, HdbRoomType, LeadSource } from "@/lib/db/schema";

const SOURCE_LABELS: Record<LeadSource, string> = {
  phone:             "Phone",
  walk_in:           "Walk-in",
  referral:          "Referral (existing client)",
  partner:           "Partner / agent",
  social_media:      "Social media",
  print_advertising: "Print advertising",
  whatsapp:          "WhatsApp",
  web:               "Web form",
  other:             "Other",
};

// Manual-add usually isn't web traffic — surface phone/walk-in first.
const SOURCE_ORDER: LeadSource[] = [
  "phone", "walk_in", "referral", "partner", "social_media",
  "print_advertising", "whatsapp", "web", "other",
];

const HDB_SUBTYPE_LABELS: Record<HdbSubtype, string> = {
  bto: "BTO", resale: "Resale", sale_of_balance: "Sale of balance",
  executive_condominium: "Executive Condominium (EC)",
  design_build_sell_scheme: "Design Build Sell Scheme",
  executive_maisonette: "Executive Maisonette", jumbo: "Jumbo",
  not_applicable: "—",
};
const HDB_ROOM_LABELS: Record<HdbRoomType, string> = {
  one_room: "1-room", two_room: "2-room", three_room: "3-room",
  four_room: "4-room", five_room: "5-room", executive: "Executive",
  jumbo: "Jumbo", multi_generation: "Multi-generation",
  studio_apartment: "Studio apartment", not_applicable: "—",
};

export function AddLeadDialog({ users }: { users: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [category, setCategory] = React.useState<PropertyCategory>("hdb");
  const [hdbSubtype, setHdbSubtype] = React.useState<HdbSubtype>("resale");
  const [hdbRoomType, setHdbRoomType] = React.useState<HdbRoomType>("four_room");
  const [scopeSummary, setScopeSummary] = React.useState("");
  const [budgetBand, setBudgetBand] = React.useState<string>("");
  const [timeline, setTimeline] = React.useState<string>("");
  const [source, setSource] = React.useState<LeadSource>("phone");
  const [assignedToUserId, setAssignedToUserId] = React.useState("");
  const [internalNotes, setInternalNotes] = React.useState("");
  const [pdpaConsent, setPdpaConsent] = React.useState(false);

  function reset() {
    setName(""); setEmail(""); setPhone(""); setAddress("");
    setCategory("hdb"); setHdbSubtype("resale"); setHdbRoomType("four_room");
    setScopeSummary(""); setBudgetBand(""); setTimeline("");
    setSource("phone"); setAssignedToUserId(""); setInternalNotes(""); setPdpaConsent(false);
  }

  const isHdbCategory = isHDB(category);
  const canSubmit = name.trim().length > 0 && pdpaConsent && !pending;

  function submit() {
    startTransition(async () => {
      const r = await createLeadAction({
        name, email, phone, propertyAddress: address,
        propertyCategory: category,
        hdbSubtype: isHdbCategory ? hdbSubtype : "not_applicable",
        hdbRoomType: isHdbCategory ? hdbRoomType : "not_applicable",
        scopeSummary, budgetBand: budgetBand || null, timeline: timeline || null,
        source, assignedToUserId,
        internalNotes, pdpaConsent,
      });
      if ("ok" in r && r.ok) {
        toast.success("Lead logged");
        reset(); setOpen(false); router.refresh();
      } else {
        const msg = "error" in r
          ? (r.error === "permission_denied" ? "You don't have permission to add leads" : r.error)
          : "Could not create";
        toast.error(msg);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger asChild>
        <Button size="sm" className="bg-primary text-primary-foreground active:scale-[0.98] transition-transform duration-100">
          <Plus className="mr-1 h-4 w-4" /> Add lead
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add lead</DialogTitle>
          <DialogDescription>
            Log a manual enquiry — phone call, walk-in, or referral introduction.
            For self-service, share the public intake URL instead.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          <div>
            <Label className="text-xs" htmlFor="al-name">Name <span className="text-destructive">*</span></Label>
            <Input id="al-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs" htmlFor="al-email">Email</Label>
              <Input id="al-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs" htmlFor="al-phone">Phone</Label>
              <Input id="al-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+65 XXXX XXXX" />
            </div>
          </div>
          <div>
            <Label className="text-xs" htmlFor="al-addr">Property address</Label>
            <Input id="al-addr" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Property category <span className="text-destructive">*</span></Label>
              <Select value={category} onValueChange={(v) => setCategory(v as PropertyCategory)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PROPERTY_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>{categoryLabels[c]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Source <span className="text-destructive">*</span></Label>
              <Select value={source} onValueChange={(v) => setSource(v as LeadSource)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SOURCE_ORDER.map((s) => (
                    <SelectItem key={s} value={s}>{SOURCE_LABELS[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {isHdbCategory && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">HDB subtype</Label>
                <Select value={hdbSubtype} onValueChange={(v) => setHdbSubtype(v as HdbSubtype)}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {HDB_SUBTYPES.filter((s) => s !== "not_applicable").map((s) => (
                      <SelectItem key={s} value={s}>{HDB_SUBTYPE_LABELS[s]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">HDB room type</Label>
                <Select value={hdbRoomType} onValueChange={(v) => setHdbRoomType(v as HdbRoomType)}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {HDB_ROOM_TYPES.filter((r) => r !== "not_applicable").map((r) => (
                      <SelectItem key={r} value={r}>{HDB_ROOM_LABELS[r]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <div>
            <Label className="text-xs" htmlFor="al-scope">Scope summary</Label>
            <textarea
              id="al-scope"
              className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
              rows={2} value={scopeSummary} onChange={(e) => setScopeSummary(e.target.value)} maxLength={2000}
              placeholder="What does the prospect want done?"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label className="text-xs">Budget band</Label>
              <Select value={budgetBand || "__none"} onValueChange={(v) => setBudgetBand(v === "__none" ? "" : v)}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">— Unknown —</SelectItem>
                  {BUDGET_BANDS.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Timeline</Label>
              <Select value={timeline || "__none"} onValueChange={(v) => setTimeline(v === "__none" ? "" : v)}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">— Unknown —</SelectItem>
                  {TIMELINES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Assign to</Label>
              <Select value={assignedToUserId || "__none"} onValueChange={(v) => setAssignedToUserId(v === "__none" ? "" : v)}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">— Unassigned —</SelectItem>
                  {users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label className="text-xs" htmlFor="al-notes">
              Internal notes <span className="text-muted-foreground">(only your team sees these)</span>
            </Label>
            <textarea
              id="al-notes"
              className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
              rows={3} value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} maxLength={2000}
              placeholder="How did we hear about this lead? Any prior context?"
            />
          </div>

          <label className="mt-1 flex items-start gap-2 rounded-md border bg-muted/30 p-3 text-xs">
            <Checkbox checked={pdpaConsent} onCheckedChange={(v) => setPdpaConsent(v === true)} className="mt-0.5" />
            <span>
              <span className="font-medium">PDPA consent</span> — Lead has consented to personal data
              handling. Required by Singapore PDPA before logging contact info.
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
            {pending ? "Logging…" : "Log lead"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
