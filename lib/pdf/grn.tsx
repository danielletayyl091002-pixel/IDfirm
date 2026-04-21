import * as React from "react";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica" },
  h1: { fontSize: 18, marginBottom: 6, fontWeight: 700 },
  h2: { fontSize: 11, marginTop: 10, color: "#666" },
  row: { flexDirection: "row", borderBottom: "1px solid #eee", paddingVertical: 4 },
  desc: { flex: 3 },
  num: { flex: 1, textAlign: "right" },
});

export type GrnPdfProps = {
  firm: { name: string; uen: string | null };
  poNumber: string;
  receivedAt: Date;
  receivedByName: string | null;
  conditionNotes: string | null;
  lines: { description: string; qtyReceived: number; condition: string }[];
};

export function GrnPdf({ firm, poNumber, receivedAt, receivedByName, conditionNotes, lines }: GrnPdfProps) {
  return (
    <Document>
      <Page size="A4" style={s.page}>
        <Text style={s.h1}>GOODS RECEIVED NOTE</Text>
        <Text>{firm.name}</Text>
        <Text>UEN: {firm.uen ?? "—"}</Text>

        <Text style={s.h2}>Against PO {poNumber}</Text>
        <Text>Received: {receivedAt.toDateString()}</Text>
        <Text>Received by: {receivedByName ?? "—"}</Text>

        <View style={{ marginTop: 12, borderTop: "1px solid #ccc" }}>
          <View style={[s.row, { fontWeight: 700 }]}>
            <Text style={s.desc}>Item</Text>
            <Text style={s.num}>Qty received</Text>
            <Text style={s.num}>Condition</Text>
          </View>
          {lines.map((l, i) => (
            <View key={i} style={s.row}>
              <Text style={s.desc}>{l.description}</Text>
              <Text style={s.num}>{l.qtyReceived}</Text>
              <Text style={s.num}>{l.condition}</Text>
            </View>
          ))}
        </View>

        {conditionNotes && (
          <View style={{ marginTop: 12 }}>
            <Text style={s.h2}>Notes</Text>
            <Text>{conditionNotes}</Text>
          </View>
        )}
      </Page>
    </Document>
  );
}

export async function renderGrnBuffer(props: GrnPdfProps): Promise<Buffer> {
  return renderToBuffer(<GrnPdf {...props} />);
}
