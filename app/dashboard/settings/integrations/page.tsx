export default function IntegrationsPage() {
  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-card p-5 text-sm">
        <div className="font-medium">Xero accounting</div>
        <div className="mt-1 text-muted-foreground">OAuth connect — <b>coming soon (Phase 3)</b>. Stub UI for now.</div>
        <button disabled className="mt-3 rounded-md border px-3 py-2 text-xs opacity-50">Connect Xero</button>
      </div>
      <div className="rounded-lg border bg-card p-5 text-sm">
        <div className="font-medium">WhatsApp Business</div>
        <div className="mt-1 text-muted-foreground">Requires Meta Business verification. Phase 3.</div>
      </div>
    </div>
  );
}
