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
import { PROPERTY_TYPES, BUDGET_BANDS, TIMELINES } from "@/lib/validation/lead";

type FormValues = {
  name: string;
  email: string;
  phone: string;
  propertyAddress: string;
  propertyType: (typeof PROPERTY_TYPES)[number];
  scopeDescription: string;
  budgetBand: (typeof BUDGET_BANDS)[number];
  timeline: (typeof TIMELINES)[number];
  referralSource: string;
  pdpaConsent: boolean;
  website: string; // honeypot
};

export function IntakeForm({ slug }: { slug: string }) {
  const { register, handleSubmit, control, formState: { isSubmitting, errors } } = useForm<FormValues>({
    defaultValues: {
      name: "", email: "", phone: "", propertyAddress: "",
      propertyType: "hdb", scopeDescription: "",
      budgetBand: "30-60k", timeline: "1-3mo",
      referralSource: "", pdpaConsent: false, website: "",
    },
  });

  async function onSubmit(values: FormValues) {
    const res = await submitLeadAction(slug, values);
    // On success the server action redirects; we only reach here on error.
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
      <div className="grid grid-cols-2 gap-3">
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
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Property type</Label>
          <Controller
            control={control}
            name="propertyType"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PROPERTY_TYPES.map((t) => <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          />
        </div>
        <div>
          <Label>Budget band (SGD)</Label>
          <Controller
            control={control}
            name="budgetBand"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {BUDGET_BANDS.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Timeline</Label>
          <Controller
            control={control}
            name="timeline"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TIMELINES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          />
        </div>
        <div>
          <Label>Referral source (optional)</Label>
          <Input {...register("referralSource")} />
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
