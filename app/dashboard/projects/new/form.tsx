"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { centsToSgd } from "@/lib/utils";
import { createProjectAction } from "../actions";

type Client = { id: string; name: string };
type User = { id: string; name: string; role: string };
type Quote = { id: string; version: number; projectId: string; projectName: string; totalCents: number; status: string };

export function NewProjectForm({
  clients, users, quotes, initialQuoteId,
}: {
  clients: Client[]; users: User[]; quotes: Quote[]; initialQuoteId?: string;
}) {
  const router = useRouter();
  const [pending, start] = React.useTransition();

  // Mode: "quote" = seed from an accepted quote, "blank" = manual.
  // Quotes that have an accepted status already belong to a project (quote.projectId
  // is NOT NULL); we still expose them here because the user flow in this slice
  // is "create a NEW project that references this quote's project context". In
  // a future slice we'll consolidate quote→project linking.
  // ?fromQuote= deep-link (gap-hunt slice 4): pre-select that specific quote
  // when present in the accepted-quotes list.
  const matchedInitial = initialQuoteId && quotes.find((q) => q.id === initialQuoteId);
  const [mode, setMode] = React.useState<"quote" | "blank">(
    matchedInitial ? "quote" : (quotes.length > 0 ? "quote" : "blank"),
  );
  const [quoteId, setQuoteId] = React.useState<string>(
    matchedInitial ? matchedInitial.id : (quotes[0]?.id ?? ""),
  );
  const [name, setName] = React.useState("");
  const [clientId, setClientId] = React.useState<string>(clients[0]?.id ?? "");
  const [ownerUserId, setOwnerUserId] = React.useState<string>("");
  const [propertyAddress, setPropertyAddress] = React.useState("");
  const [startDate, setStartDate] = React.useState("");
  const [targetCompletionDate, setTargetCompletionDate] = React.useState("");
  const [budgetSgd, setBudgetSgd] = React.useState("");

  // When a quote is selected, pre-fill name + budget from it.
  const selectedQuote = quotes.find((q) => q.id === quoteId);
  React.useEffect(() => {
    if (mode === "quote" && selectedQuote) {
      setName(`${selectedQuote.projectName} (v${selectedQuote.version})`);
      setBudgetSgd((selectedQuote.totalCents / 100).toFixed(2));
    }
  }, [mode, selectedQuote]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !clientId) { toast.error("Name and client are required"); return; }
    start(async () => {
      const budgetCents = Math.round(parseFloat(budgetSgd || "0") * 100);
      const res = await createProjectAction({
        name: name.trim(),
        clientId,
        propertyAddress: propertyAddress.trim() || null,
        ownerUserId: ownerUserId || null,
        startDate: startDate || null,
        targetCompletionDate: targetCompletionDate || null,
        budgetTotalCents: Number.isFinite(budgetCents) ? budgetCents : 0,
      });
      if (res.ok) {
        toast.success("Project created");
        router.push(`/dashboard/projects/${res.id}` as never);
      } else {
        toast.error("Failed to create project");
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex gap-2">
        <Button type="button" variant={mode === "quote" ? "default" : "outline"} size="sm" onClick={() => setMode("quote")} disabled={quotes.length === 0}>
          From accepted quote
        </Button>
        <Button type="button" variant={mode === "blank" ? "default" : "outline"} size="sm" onClick={() => setMode("blank")}>
          Blank project
        </Button>
      </div>

      {mode === "quote" && (
        <div>
          <Label>Quote</Label>
          <Select value={quoteId} onValueChange={setQuoteId}>
            <SelectTrigger><SelectValue placeholder="Pick a quote" /></SelectTrigger>
            <SelectContent>
              {quotes.map((q) => (
                <SelectItem key={q.id} value={q.id}>
                  {q.projectName} v{q.version} — {centsToSgd(q.totalCents)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <Label>Project name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div>
          <Label>Client</Label>
          <Select value={clientId} onValueChange={setClientId}>
            <SelectTrigger><SelectValue placeholder="Pick a client" /></SelectTrigger>
            <SelectContent>
              {clients.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div>
        <Label>Property address</Label>
        <Input value={propertyAddress} onChange={(e) => setPropertyAddress(e.target.value)} placeholder="e.g. 123 Clementi Rd #04-56" />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <Label>Owner (designer)</Label>
          <Select value={ownerUserId} onValueChange={setOwnerUserId}>
            <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
            <SelectContent>
              {users.map((u) => (
                <SelectItem key={u.id} value={u.id}>{u.name} · {u.role}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Start date</Label>
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div>
          <Label>Target completion</Label>
          <Input type="date" value={targetCompletionDate} onChange={(e) => setTargetCompletionDate(e.target.value)} />
        </div>
      </div>

      <div>
        <Label>Budget total (SGD)</Label>
        <Input type="number" step="0.01" min="0" value={budgetSgd} onChange={(e) => setBudgetSgd(e.target.value)} placeholder="0.00" />
        <p className="mt-1 text-xs text-muted-foreground">Tracked vs actual spend as you attach POs and supplier invoices.</p>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" disabled={pending || !name.trim() || !clientId}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Create project
        </Button>
      </div>
    </form>
  );
}
