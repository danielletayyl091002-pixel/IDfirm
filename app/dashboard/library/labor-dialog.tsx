"use client";

import * as React from "react";
import { useForm, Controller } from "react-hook-form";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LaborInputSchema, LABOR_TRADES, LABOR_UNITS, type LaborRow } from "@/lib/validation/labor";
import { createLaborAction, updateLaborAction } from "./actions";
import { centsToSgd } from "@/lib/utils";
import { toast } from "@/components/ui/sonner";

type FormValues = {
  trade: (typeof LABOR_TRADES)[number];
  rateSgd: string;
  unit: (typeof LABOR_UNITS)[number];
};

export function LaborDialog(props:
  | { mode: "create"; onClose: (saved?: LaborRow) => void }
  | { mode: "edit"; row: LaborRow; onClose: (saved?: LaborRow) => void }
) {
  const initial: FormValues = props.mode === "edit"
    ? { trade: props.row.trade as (typeof LABOR_TRADES)[number], rateSgd: centsToSgd(props.row.rateCents), unit: props.row.unit }
    : { trade: "carpentry", rateSgd: "", unit: "per_day" };

  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const { handleSubmit, control, register, formState: { isSubmitting } } = useForm<FormValues>({ defaultValues: initial });

  async function onSubmit(values: FormValues) {
    setSubmitError(null);
    const parsed = LaborInputSchema.safeParse(values);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      setSubmitError(msg);
      toast.error(props.mode === "create" ? "Create failed" : "Edit failed", { description: msg });
      return;
    }
    try {
      const res = props.mode === "create"
        ? await createLaborAction(parsed.data)
        : await updateLaborAction(props.row.id, parsed.data);
      if (!res.ok) throw new Error((res as { error?: string }).error ?? "Save failed");
      props.onClose(res.row);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Save failed";
      setSubmitError(msg);
      toast.error(props.mode === "create" ? "Create failed" : "Edit failed", { description: msg });
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) props.onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{props.mode === "create" ? "Add labor rate" : "Edit labor rate"}</DialogTitle>
          <DialogDescription>Rate is entered in SGD with up to 2 decimals, stored as integer cents.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div>
            <Label>Trade</Label>
            <Controller
              control={control}
              name="trade"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LABOR_TRADES.map((t) => <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
          <div>
            <Label>Rate (SGD)</Label>
            <Input inputMode="decimal" placeholder="420.00" {...register("rateSgd", { required: true })} />
          </div>
          <div>
            <Label>Unit</Label>
            <Controller
              control={control}
              name="unit"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LABOR_UNITS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {submitError && (
            <div className="rounded-md border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {submitError}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => props.onClose()}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : props.mode === "create" ? "Create" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
