"use client";

import * as React from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { MaterialInputSchema, MATERIAL_CATEGORIES, type MaterialInput, type MaterialRow } from "@/lib/validation/material";
import { createMaterialAction, updateMaterialAction } from "./actions";
import { centsToSgd } from "@/lib/utils";
import { toast } from "@/components/ui/sonner";

type FormValues = {
  category: string;
  sku: string;
  description: string;
  unit: string;
  unitCostSgd: string;
  markupPct: string;
  vendor: string;
  leadTimeDays: string;
  hdbApproved: boolean;
  tagsCsv: string;
};

function rowToForm(r: MaterialRow): FormValues {
  return {
    category: r.category,
    sku: r.sku ?? "",
    description: r.description,
    unit: r.unit,
    unitCostSgd: centsToSgd(r.unitCostCents),
    markupPct: (r.markupPctBps / 100).toFixed(2),
    vendor: r.vendor ?? "",
    leadTimeDays: r.leadTimeDays?.toString() ?? "",
    hdbApproved: r.hdbApproved,
    tagsCsv: r.tags.join(", "),
  };
}

function emptyForm(): FormValues {
  return {
    category: "tiling",
    sku: "",
    description: "",
    unit: "sqft",
    unitCostSgd: "",
    markupPct: "30",
    vendor: "",
    leadTimeDays: "",
    hdbApproved: false,
    tagsCsv: "",
  };
}

export function MaterialDialog(props:
  | { mode: "create"; onClose: (saved?: MaterialRow) => void }
  | { mode: "edit"; row: MaterialRow; onClose: (saved?: MaterialRow) => void }
) {
  const initial = props.mode === "edit" ? rowToForm(props.row) : emptyForm();
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const { register, handleSubmit, formState: { errors, isSubmitting }, control } = useForm<FormValues>({
    defaultValues: initial,
  });

  async function onSubmit(values: FormValues) {
    setSubmitError(null);
    const input: unknown = {
      category: values.category,
      sku: values.sku || null,
      description: values.description,
      unit: values.unit,
      unitCostSgd: values.unitCostSgd,
      markupPctBps: Math.round(Number(values.markupPct) * 100),
      vendor: values.vendor || null,
      leadTimeDays: values.leadTimeDays ? Number(values.leadTimeDays) : null,
      hdbApproved: values.hdbApproved,
      tags: values.tagsCsv.split(",").map((t) => t.trim()).filter(Boolean),
    };

    const parsed = MaterialInputSchema.safeParse(input);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      setSubmitError(msg);
      toast.error(props.mode === "create" ? "Create failed" : "Edit failed", { description: msg });
      return;
    }

    try {
      const res = props.mode === "create"
        ? await createMaterialAction(parsed.data)
        : await updateMaterialAction(props.row.id, parsed.data);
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
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{props.mode === "create" ? "Add material" : "Edit material"}</DialogTitle>
          <DialogDescription>SGD values are stored as integer cents. Tags are comma-separated.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-2 gap-3">
          <div className="col-span-1">
            <Label>Category</Label>
            <Controller
              control={control}
              name="category"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MATERIAL_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
          <div className="col-span-1">
            <Label>SKU</Label>
            <Input placeholder="TILE-001" {...register("sku")} />
          </div>
          <div className="col-span-2">
            <Label>Description</Label>
            <Input {...register("description", { required: true })} />
            {errors.description && <p className="mt-1 text-xs text-destructive">Required.</p>}
          </div>
          <div className="col-span-1">
            <Label>Unit</Label>
            <Input placeholder="sqft, pc, linear_ft" {...register("unit", { required: true })} />
          </div>
          <div className="col-span-1">
            <Label>Unit cost (SGD)</Label>
            <Input inputMode="decimal" placeholder="8.50" {...register("unitCostSgd", { required: true })} />
          </div>
          <div className="col-span-1">
            <Label>Markup %</Label>
            <Input inputMode="decimal" placeholder="30" {...register("markupPct", { required: true })} />
          </div>
          <div className="col-span-1">
            <Label>Lead time (days)</Label>
            <Input inputMode="numeric" {...register("leadTimeDays")} />
          </div>
          <div className="col-span-2">
            <Label>Vendor</Label>
            <Input {...register("vendor")} />
          </div>
          <div className="col-span-2">
            <Label>Tags (comma-separated)</Label>
            <Input placeholder="bathroom, floor" {...register("tagsCsv")} />
          </div>
          <div className="col-span-2 flex items-center gap-3">
            <Controller
              control={control}
              name="hdbApproved"
              render={({ field }) => (
                <Switch checked={field.value} onCheckedChange={field.onChange} />
              )}
            />
            <Label>HDB approved</Label>
          </div>

          {submitError && (
            <div className="col-span-2 rounded-md border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {submitError}
            </div>
          )}

          <DialogFooter className="col-span-2">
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
