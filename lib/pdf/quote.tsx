import * as React from "react";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { centsToSgd } from "@/lib/utils";

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica" },
  h1: { fontSize: 18, marginBottom: 6, fontWeight: 700 },
  h2: { fontSize: 11, marginTop: 8, marginBottom: 4, color: "#666" },
  table: { marginTop: 10, borderTop: "1px solid #ccc" },
  row: { flexDirection: "row", borderBottom: "1px solid #eee", paddingVertical: 4 },
  cellDesc: { flex: 3 },
  cellNum: { flex: 1, textAlign: "right" },
  totals: { marginTop: 12, alignItems: "flex-end" },
  totalRow: { flexDirection: "row", gap: 24 },
  bold: { fontWeight: 700 },
  muted: { color: "#888" },
});

export type QuotePdfProps = {
  firm: { name: string; uen: string | null };
  project: { name: string };
  quote: {
    id: string;
    status: string;
    version: number;
    subtotalCents: number;
    gstCents: number;
    totalCents: number;
    marginPctBps: number;
    createdAt: Date;
  };
  lines: {
    position: number;
    category: string;
    description: string;
    qty: number;
    unit: string;
    unitPriceCents: number;
    totalCents: number;
  }[];
};

export function QuotePdf({ firm, project, quote, lines }: QuotePdfProps) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>{firm.name}</Text>
        <Text style={styles.muted}>UEN {firm.uen ?? "—"}</Text>

        <Text style={styles.h2}>Quotation v{quote.version} — {project.name}</Text>
        <Text style={styles.muted}>
          {quote.createdAt.toDateString()} · status: {quote.status} · id: {quote.id.slice(0, 8)}
        </Text>

        <View style={styles.table}>
          <View style={[styles.row, styles.bold]}>
            <Text style={styles.cellDesc}>Description</Text>
            <Text style={styles.cellNum}>Qty</Text>
            <Text style={styles.cellNum}>Unit</Text>
            <Text style={styles.cellNum}>Unit price</Text>
            <Text style={styles.cellNum}>Total</Text>
          </View>
          {lines.map((l) => (
            <View key={l.position} style={styles.row}>
              <Text style={styles.cellDesc}>{l.position}. {l.description}</Text>
              <Text style={styles.cellNum}>{l.qty}</Text>
              <Text style={styles.cellNum}>{l.unit}</Text>
              <Text style={styles.cellNum}>{centsToSgd(l.unitPriceCents)}</Text>
              <Text style={styles.cellNum}>{centsToSgd(l.totalCents)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.totals}>
          <View style={styles.totalRow}><Text>Subtotal:</Text><Text>SGD {centsToSgd(quote.subtotalCents)}</Text></View>
          <View style={styles.totalRow}><Text>GST 9%:</Text><Text>SGD {centsToSgd(quote.gstCents)}</Text></View>
          <View style={styles.totalRow}><Text style={styles.bold}>Total:</Text><Text style={styles.bold}>SGD {centsToSgd(quote.totalCents)}</Text></View>
        </View>
      </Page>
    </Document>
  );
}

export async function renderQuoteBuffer(props: QuotePdfProps): Promise<Buffer> {
  return renderToBuffer(<QuotePdf {...props} />);
}
