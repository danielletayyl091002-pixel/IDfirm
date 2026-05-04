"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, X, CreditCard, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { centsToSgd } from "@/lib/utils";
import {
  cancelInvoiceAction, recordPartialPaymentAction, markInvoicePaidAction,
} from "../../actions";

export function InvoiceActionsPanel(props: {
  invoiceId: string;
  status: "draft" | "sent" | "paid" | "cancelled";
  totalCents: number;
  paidAmountCents: number;
  balanceCents: number;
  canEdit: boolean;
  canCancel: boolean;
}) {
  const router = useRouter();
  const isClosed = props.status === "paid" || props.status === "cancelled";
  const canRecordPayment = props.canEdit && (props.status === "sent") && props.balanceCents > 0;
  const canMarkPaid = canRecordPayment;
  const canCancel = props.canCancel && (props.status === "draft" || props.status === "sent") && props.balanceCents === props.totalCents;
  // Note: canCancel deliberately excludes invoices with any payment recorded —
  // partial-paid → cancellation is a refund concern, out of scope.

  if (isClosed && !canCancel && !canRecordPayment) {
    return (
      <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        Invoice is {props.status}. No further actions available.
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canRecordPayment && (
        <PartialPaymentDialog
          invoiceId={props.invoiceId}
          balanceCents={props.balanceCents}
          onDone={() => router.refresh()}
        />
      )}
      {canMarkPaid && (
        <MarkPaidDialog
          invoiceId={props.invoiceId}
          balanceCents={props.balanceCents}
          onDone={() => router.refresh()}
        />
      )}
      {canCancel && (
        <CancelDialog
          invoiceId={props.invoiceId}
          onDone={() => router.refresh()}
        />
      )}
    </div>
  );
}

function PartialPaymentDialog({
  invoiceId, balanceCents, onDone,
}: { invoiceId: string; balanceCents: number; onDone: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [amountSgd, setAmountSgd] = React.useState("");
  const [method, setMethod] = React.useState("");
  const [ref, setRef] = React.useState("");
  const [pending, startTransition] = React.useTransition();

  const amountCents = Math.round(parseFloat(amountSgd || "0") * 100);
  const valid = amountCents > 0 && amountCents <= balanceCents;

  function submit() {
    if (!valid) return;
    startTransition(async () => {
      const r = await recordPartialPaymentAction(invoiceId, amountCents, {
        paymentMethod: method || null,
        paymentReference: ref || null,
      });
      if ("ok" in r && r.ok) {
        toast.success(
          r.newBalanceCents === 0
            ? "Payment recorded — invoice fully paid"
            : `Payment recorded — balance ${centsToSgd(r.newBalanceCents)}`,
        );
        setOpen(false);
        setAmountSgd(""); setMethod(""); setRef("");
        onDone();
      } else {
        toast.error("Could not record", { description: "error" in r ? r.error : undefined });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <CreditCard className="mr-1 h-3.5 w-3.5" />Record partial payment
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record partial payment</DialogTitle>
          <DialogDescription>
            Outstanding balance: <span className="font-mono tabular-nums">{centsToSgd(balanceCents)}</span>.
            Enter an amount up to (but not exceeding) the balance.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label className="text-xs" htmlFor="amt">Amount (SGD) <span className="text-destructive">*</span></Label>
            <Input
              id="amt" type="number" step="0.01" min="0.01"
              max={(balanceCents / 100).toString()}
              value={amountSgd}
              onChange={(e) => setAmountSgd(e.target.value)}
              className="font-mono tabular-nums"
              autoFocus
            />
            {amountSgd && !valid && (
              <p className="mt-1 text-xs text-destructive">
                Amount must be &gt; 0 and ≤ balance ({centsToSgd(balanceCents)}).
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs" htmlFor="method">Payment method</Label>
              <Input id="method" value={method} onChange={(e) => setMethod(e.target.value)} placeholder="bank · cheque · cash" />
            </div>
            <div>
              <Label className="text-xs" htmlFor="ref">Reference</Label>
              <Input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="txn id / cheque #" />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
          <Button onClick={submit} disabled={pending || !valid}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Record payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MarkPaidDialog({
  invoiceId, balanceCents, onDone,
}: { invoiceId: string; balanceCents: number; onDone: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [method, setMethod] = React.useState("");
  const [ref, setRef] = React.useState("");
  const [pending, startTransition] = React.useTransition();

  function submit() {
    startTransition(async () => {
      const r = await markInvoicePaidAction(invoiceId, {
        paymentMethod: method || null,
        paymentReference: ref || null,
      });
      if ("ok" in r && r.ok) {
        toast.success("Invoice marked fully paid");
        setOpen(false);
        setMethod(""); setRef("");
        onDone();
      } else {
        toast.error("Could not mark paid", { description: "error" in r ? r.error : undefined });
      }
    });
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <CheckCircle2 className="mr-1 h-3.5 w-3.5" />Mark paid in full
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mark invoice as fully paid</DialogTitle>
          <DialogDescription>
            Records a single payment of <span className="font-mono tabular-nums">{centsToSgd(balanceCents)}</span> and closes the invoice.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs" htmlFor="mp-method">Payment method</Label>
            <Input id="mp-method" value={method} onChange={(e) => setMethod(e.target.value)} placeholder="bank · cheque · cash" />
          </div>
          <div>
            <Label className="text-xs" htmlFor="mp-ref">Reference</Label>
            <Input id="mp-ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="txn id / cheque #" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
          <Button onClick={submit} disabled={pending}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Mark paid
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CancelDialog({
  invoiceId, onDone,
}: { invoiceId: string; onDone: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [pending, startTransition] = React.useTransition();
  const valid = reason.trim().length >= 3;
  function submit() {
    if (!valid) return;
    startTransition(async () => {
      const r = await cancelInvoiceAction(invoiceId, reason);
      if ("ok" in r && r.ok) {
        toast.success("Invoice cancelled");
        setOpen(false); setReason(""); onDone();
      } else {
        toast.error("Could not cancel", { description: "error" in r ? r.error : undefined });
      }
    });
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <X className="mr-1 h-3.5 w-3.5" />Cancel invoice
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel this invoice?</DialogTitle>
          <DialogDescription>
            Cancellation is preserved in the activity log; the invoice cannot be
            uncancelled. Refunds for partially-paid invoices are out of scope.
          </DialogDescription>
        </DialogHeader>
        <div>
          <Label className="text-xs" htmlFor="reason">Reason <span className="text-destructive">*</span></Label>
          <textarea
            id="reason"
            className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
            rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000}
            placeholder="e.g. issued in error · scope changed · client request"
          />
          {reason && !valid && <p className="mt-1 text-xs text-destructive">Reason must be at least 3 characters.</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
          <Button onClick={submit} disabled={pending || !valid}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Cancel invoice
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
