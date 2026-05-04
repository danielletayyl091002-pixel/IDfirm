"use client";

import * as React from "react";
import { useForm, Controller } from "react-hook-form";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { submitLeadAction } from "./actions";
import { BUDGET_BANDS, TIMELINES } from "@/lib/validation/lead";
import {
  groupCategories, groupLabels, categoryLabels, hdbSubtypeLabels,
  hdbRoomTypeLabels, tenureLabels, isHDB, type CategoryGroup,
} from "@/lib/property/classification";
import type { PropertyCategory, HdbSubtype, HdbRoomType, TenureType } from "@/lib/db/schema";

type FormValues = {
  name: string;
  email: string;
  phone: string;
  propertyAddress: string;
  propertyCategory: PropertyCategory;
  hdbSubtype: HdbSubtype;
  hdbRoomType: HdbRoomType;
  floorAreaSqft: number | null;
  floorLevel: number | null;
  yearBuilt: number | null;
  tenure: TenureType;
  leaseRemainingYears: number | null;
  scopeDescription: string;
  budgetBand: (typeof BUDGET_BANDS)[number];
  timeline: (typeof TIMELINES)[number];
  referralSource: string;
  source: "web" | "referral" | "social_media" | "print_advertising" | "walk_in" | "whatsapp" | "other";
  pdpaConsent: boolean;
  website: string; // honeypot
};

const HDB_SUBTYPE_OPTIONS: HdbSubtype[] = ["bto", "resale", "sale_of_balance", "executive_condominium", "executive_maisonette", "jumbo"];
const HDB_ROOM_OPTIONS: HdbRoomType[] = ["two_room", "three_room", "four_room", "five_room", "executive", "jumbo", "studio_apartment"];
const TENURE_OPTIONS: TenureType[] = ["freehold", "leasehold_99", "leasehold_999", "leasehold_103", "leasehold_other", "unknown"];
const GROUP_ORDER: CategoryGroup[] = ["public_housing", "private_strata", "landed", "commercial", "special"];

export function IntakeForm({ slug }: { slug: string }) {
  const { register, handleSubmit, control, watch, setValue, formState: { isSubmitting, errors } } = useForm<FormValues>({
    defaultValues: {
      name: "", email: "", phone: "", propertyAddress: "",
      propertyCategory: "hdb",
      hdbSubtype: "resale", hdbRoomType: "four_room",
      floorAreaSqft: null, floorLevel: null, yearBuilt: null,
      tenure: "unknown", leaseRemainingYears: null,
      scopeDescription: "",
      budgetBand: "30-60k", timeline: "1-3mo",
      referralSource: "", pdpaConsent: false, website: "",
    },
  });
  const [showAdvanced, setShowAdvanced] = React.useState(false);
  const category = watch("propertyCategory");
  const isHdb = isHDB(category);
  const isLanded = ["landed_terrace","landed_semi_detached","landed_detached","landed_bungalow","good_class_bungalow"].includes(category);
  const isConservation = category === "shophouse_commercial_conservation" || category === "good_class_bungalow";

  // When category flips off HDB, reset HDB fields to not_applicable so Zod
  // refinement is clean.
  React.useEffect(() => {
    if (!isHdb) {
      setValue("hdbSubtype", "not_applicable");
      setValue("hdbRoomType", "not_applicable");
    } else {
      setValue("hdbSubtype", "resale");
      setValue("hdbRoomType", "four_room");
    }
  }, [isHdb, setValue]);

  async function onSubmit(values: FormValues) {
    const payload = {
      ...values,
      floorAreaSqft: values.floorAreaSqft ? Number(values.floorAreaSqft) : null,
      floorLevel: values.floorLevel ? Number(values.floorLevel) : null,
      yearBuilt: values.yearBuilt ? Number(values.yearBuilt) : null,
      leaseRemainingYears: values.leaseRemainingYears ? Number(values.leaseRemainingYears) : null,
    };
    const res = await submitLeadAction(slug, payload);
    if (res && !res.ok) {
      if (res.code === "rate_limited") {
        const mins = Math.ceil((res.retryAfterMs ?? 0) / 60_000);
        toast.error("Too many submissions", { description: `Please try again in ~${mins} minute(s).` });
      } else if (res.code === "firm_not_found") {
        toast.error("Firm not found", { description: "This intake link is invalid." });
      } else if (res.code === "honeypot") {
        toast.error("Submission blocked");
      } else {
        toast.error("Please fix the errors", {
          description: res.issues?.slice(0, 3).map((i) => `${i.path}: ${i.message}`).join("\n") ?? "Validation failed",
        });
      }
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
      <div>
        <Label>Your name</Label>
        <Input {...register("name", { required: true })} />
        {errors.name && <p className="mt-1 text-xs text-destructive">Required.</p>}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <Label>Email</Label>
          <Input type="email" {...register("email", { required: true })} />
        </div>
        <div>
          <Label>Phone</Label>
          <Input {...register("phone", { required: true })} />
        </div>
      </div>
      <div>
        <Label>Property address</Label>
        <Input {...register("propertyAddress", { required: true })} />
      </div>

      <div>
        <Label>Property type</Label>
        <Controller
          control={control}
          name="propertyCategory"
          render={({ field }) => (
            <div className="mt-1 space-y-3">
              {GROUP_ORDER.map((g) => (
                <fieldset key={g} className="rounded-md border p-3">
                  <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{groupLabels[g]}</legend>
                  <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2 md:grid-cols-3">
                    {groupCategories[g].map((c) => (
                      <label key={c} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted">
                        <input type="radio" value={c} checked={field.value === c} onChange={() => field.onChange(c)} />
                        <span>{categoryLabels[c]}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
          )}
        />
      </div>

      {isHdb && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Label>HDB scheme</Label>
            <Controller control={control} name="hdbSubtype" render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {HDB_SUBTYPE_OPTIONS.map((s) => <SelectItem key={s} value={s}>{hdbSubtypeLabels[s]}</SelectItem>)}
                </SelectContent>
              </Select>
            )} />
          </div>
          <div>
            <Label>Flat type</Label>
            <Controller control={control} name="hdbRoomType" render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {HDB_ROOM_OPTIONS.map((s) => <SelectItem key={s} value={s}>{hdbRoomTypeLabels[s]}</SelectItem>)}
                </SelectContent>
              </Select>
            )} />
          </div>
        </div>
      )}

      {isLanded && (
        <div>
          <Label>Tenure</Label>
          <Controller control={control} name="tenure" render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {TENURE_OPTIONS.map((t) => <SelectItem key={t} value={t}>{tenureLabels[t]}</SelectItem>)}
              </SelectContent>
            </Select>
          )} />
        </div>
      )}

      {isConservation && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Heads-up:</strong> conservation property — URA approval likely required for any external/structural work.
        </div>
      )}

      <button type="button" onClick={() => setShowAdvanced((v) => !v)} className="text-xs text-muted-foreground underline">
        {showAdvanced ? "Hide" : "Show"} advanced property details
      </button>
      {showAdvanced && (
        <div className="grid grid-cols-2 gap-3 rounded-md border p-3">
          <div><Label>Floor area (sqft)</Label><Input type="number" {...register("floorAreaSqft", { valueAsNumber: true })} /></div>
          <div><Label>Floor level</Label><Input type="number" {...register("floorLevel", { valueAsNumber: true })} /></div>
          <div><Label>Year built</Label><Input type="number" {...register("yearBuilt", { valueAsNumber: true })} /></div>
          <div><Label>Lease remaining (yrs)</Label><Input type="number" {...register("leaseRemainingYears", { valueAsNumber: true })} /></div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <Label>Budget band (SGD)</Label>
          <Controller control={control} name="budgetBand" render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {BUDGET_BANDS.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
              </SelectContent>
            </Select>
          )} />
        </div>
        <div>
          <Label>Timeline</Label>
          <Controller control={control} name="timeline" render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {TIMELINES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          )} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <Label>How did you hear about us?</Label>
          <Controller
            name="source"
            control={control}
            defaultValue="web"
            render={({ field }) => (
              <Select onValueChange={field.onChange} value={field.value || "web"}>
                <SelectTrigger><SelectValue placeholder="Select…" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="web">Web search</SelectItem>
                  <SelectItem value="referral">Referral (friend / past client)</SelectItem>
                  <SelectItem value="social_media">Social media</SelectItem>
                  <SelectItem value="print_advertising">Print advertising</SelectItem>
                  <SelectItem value="walk_in">Walk-in</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </div>
        <div>
          <Label>Referrer name (optional)</Label>
          <Input {...register("referralSource")} placeholder="if referred — who?" />
        </div>
      </div>
      <div>
        <Label>Tell us about your project</Label>
        <textarea
          {...register("scopeDescription", { required: true, minLength: 10 })}
          rows={5}
          className="mt-1 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      </div>

      {/* Honeypot — CSS-hidden; any non-empty value flags a bot. */}
      <div className="hidden" aria-hidden="true">
        <Label htmlFor="website">Website</Label>
        <Input id="website" tabIndex={-1} autoComplete="off" {...register("website")} />
      </div>

      <div className="flex items-start gap-2 rounded-md border bg-muted/30 p-3 text-sm">
        <input type="checkbox" id="pdpa" {...register("pdpaConsent", { required: true })} className="mt-1" />
        <label htmlFor="pdpa" className="text-xs">
          I consent to this firm collecting and processing my personal data for the purpose of this project.
          See our <Link href="/privacy" className="underline">privacy notice</Link>.
        </label>
      </div>

      <Button type="submit" disabled={isSubmitting} className="w-full">
        {isSubmitting ? "Submitting…" : "Submit"}
      </Button>
    </form>
  );
}
