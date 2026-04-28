import Link from "next/link";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import { LinkedSection } from "../parts";

type Quote = { id: string; version: number; status: string; totalCents: number; createdAt: Date };
type Contract = { id: string; templateVersion: string; status: string; signedAt: Date | null };
type Invoice = { id: string; invoiceNumber: string | null; type: string; status: string; totalCents: number };

export function LinkedTab({
  quotes, contracts, invoices,
}: { quotes: Quote[]; contracts: Contract[]; invoices: Invoice[] }) {
  const empty = quotes.length === 0 && contracts.length === 0 && invoices.length === 0;
  return (
    <ContentCard>
      <ContentCardHeader title="Linked records" subtitle="Quotes · contracts · invoices tied to this project" />
      <ContentCardBody padded={empty}>
        {empty ? (
          <p className="text-sm text-muted-foreground">No linked records yet.</p>
        ) : (
          <>
            {quotes.length > 0 && (
              <LinkedSection title="Quotes">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Version</TableHead><TableHead>Status</TableHead>
                      <TableHead className="text-right">Total</TableHead><TableHead>Created</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {quotes.map((q) => (
                      <TableRow key={q.id}>
                        <TableCell>
                          <Link href={`/dashboard/quotes/${q.id}` as never} className="text-primary hover:underline">
                            v{q.version}
                          </Link>
                        </TableCell>
                        <TableCell>{q.status}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{centsToSgd(q.totalCents)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {new Date(q.createdAt).toLocaleDateString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </LinkedSection>
            )}
            {contracts.length > 0 && (
              <LinkedSection title="Contracts">
                <Table>
                  <TableHeader>
                    <TableRow><TableHead>Template</TableHead><TableHead>Status</TableHead><TableHead>Signed at</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {contracts.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell>
                          <Link href={`/dashboard/contracts/${c.id}` as never} className="text-primary hover:underline">
                            {c.templateVersion}
                          </Link>
                        </TableCell>
                        <TableCell>{c.status}</TableCell>
                        <TableCell className="text-xs">{c.signedAt ? new Date(c.signedAt).toLocaleString() : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </LinkedSection>
            )}
            {invoices.length > 0 && (
              <LinkedSection title="Invoices">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>#</TableHead><TableHead>Type</TableHead>
                      <TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invoices.map((i) => (
                      <TableRow key={i.id}>
                        <TableCell className="font-mono text-xs">{i.invoiceNumber}</TableCell>
                        <TableCell>{i.type}</TableCell>
                        <TableCell>{i.status}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{centsToSgd(i.totalCents)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </LinkedSection>
            )}
          </>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
