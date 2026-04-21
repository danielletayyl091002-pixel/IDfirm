import * as React from "react";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { centsToSgd } from "@/lib/utils";

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica" },
  h1: { fontSize: 18, marginBottom: 6, fontWeight: 700 },
  h2: { fontSize: 11, marginTop: 10, color: "#666" },
  row: { flexDirection: "row", borderBottom: "1px solid #eee", paddingVertical: 4 },
  desc: { flex: 3 },
  num: { flex: 1, textAlign: "right" },
  bold: { fontWeight: 700 },
});

export type PoPdfProps = {
  firm: { name: string; uen: string | null };
  vendor: { name: string; uen: string | null; email: string | null; paymentTermsDays: number };
  po: {
    poNumber: string; status: string; totalCents: number; gstCents: number;
    issuedAt: Date | null; expectedDeliveryAt: Date | null;
  };
  lines: { description: string; qty: number; unit: string; unitPriceCents: number; totalCents: number }[];
};

export function PurchaseOrderPdf({ firm, vendor, po, lines }: PoPdfProps) {
  const subtotal = po.totalCents - po.gstCents;
  return (
    <Document>
      <Page size="A4" style={s.page}>
        <Text style={s.h1}>PURCHASE ORDER</Text>
        <Text>{firm.name}</Text>
        <Text>UEN: {firm.uen ?? "—"}</Text>

        <Text style={s.h2}>PO {po.poNumber} · status {po.status}</Text>
        <Text>Issued: {po.issuedAt ? po.issuedAt.toDateString() : "—"}</Text>
        <Text>Expected delivery: {po.expectedDeliveryAt ? po.expectedDeliveryAt.toDateString() : "—"}</Text>

        <Text style={s.h2}>Vendor</Text>
        <Text>{vendor.name} (UEN: {vendor.uen ?? "—"})</Text>
        <Text>Payment terms: {vendor.paymentTermsDays} days</Text>
        {vendor.email && <Text>{vendor.email}</Text>}

        <View style={{ marginTop: 12, borderTop: "1px solid #ccc" }}>
          <View style={[s.row, s.bold]}>
            <Text style={s.desc}>Description</Text>
            <Text style={s.num}>Qty</Text>
            <Text style={s.num}>Unit</Text>
            <Text style={s.num}>Unit price</Text>
            <Text style={s.num}>Total</Text>
          </View>
          {lines.map((l, i) => (
            <View key={i} style={s.row}>
              <Text style={s.desc}>{l.description}</Text>
              <Text style={s.num}>{l.qty}</Text>
              <Text style={s.num}>{l.unit}</Text>
              <Text style={s.num}>{centsToSgd(l.unitPriceCents)}</Text>
              <Text style={s.num}>{centsToSgd(l.totalCents)}</Text>
            </View>
          ))}
        </View>

        <View style={{ marginTop: 12, alignItems: "flex-end" }}>
          <Text>Subtotal: SGD {centsToSgd(subtotal)}</Text>
          <Text>GST 9%: SGD {centsToSgd(po.gstCents)}</Text>
          <Text style={s.bold}>Total: SGD {centsToSgd(po.totalCents)}</Text>
        </View>
      </Page>
    </Document>
  );
}

export async function renderPoBuffer(props: PoPdfProps): Promise<Buffer> {
  return renderToBuffer(<PurchaseOrderPdf {...props} />);
}
