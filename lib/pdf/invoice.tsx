import * as React from "react";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { centsToSgd } from "@/lib/utils";

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica" },
  h1: { fontSize: 18, marginBottom: 6, fontWeight: 700 },
  row: { flexDirection: "row", paddingVertical: 2 },
  label: { flex: 1, color: "#666" },
  value: { flex: 2, textAlign: "right" },
  big: { fontSize: 14, fontWeight: 700 },
  mt: { marginTop: 10 },
});

export type InvoicePdfProps = {
  firm: { name: string; uen: string | null; invoicePrefix: string };
  client: { name: string; address: string | null };
  invoice: {
    number: string; type: string; status: string;
    amountCents: number; gstCents: number; totalCents: number;
    issuedAt: Date; dueDate: Date | null;
    paymentMethod: string | null; paymentReference: string | null;
  };
};

export function InvoicePdf({ firm, client, invoice }: InvoicePdfProps) {
  return (
    <Document>
      <Page size="A4" style={s.page}>
        <Text style={s.h1}>TAX INVOICE</Text>
        <Text>{firm.name}</Text>
        <Text>UEN: {firm.uen ?? "—"}</Text>
        <View style={s.mt}>
          <View style={s.row}><Text style={s.label}>Invoice #</Text><Text style={s.value}>{invoice.number}</Text></View>
          <View style={s.row}><Text style={s.label}>Issued</Text><Text style={s.value}>{invoice.issuedAt.toDateString()}</Text></View>
          {invoice.dueDate && (<View style={s.row}><Text style={s.label}>Due</Text><Text style={s.value}>{invoice.dueDate.toDateString()}</Text></View>)}
          <View style={s.row}><Text style={s.label}>Type</Text><Text style={s.value}>{invoice.type}</Text></View>
          <View style={s.row}><Text style={s.label}>Status</Text><Text style={s.value}>{invoice.status}</Text></View>
        </View>
        <View style={s.mt}>
          <Text>Bill to: {client.name}</Text>
          {client.address && <Text>{client.address}</Text>}
        </View>
        <View style={s.mt}>
          <View style={s.row}><Text style={s.label}>Subtotal</Text><Text style={s.value}>SGD {centsToSgd(invoice.amountCents)}</Text></View>
          <View style={s.row}><Text style={s.label}>GST 9%</Text><Text style={s.value}>SGD {centsToSgd(invoice.gstCents)}</Text></View>
          <View style={s.row}><Text style={[s.label, s.big]}>Total</Text><Text style={[s.value, s.big]}>SGD {centsToSgd(invoice.totalCents)}</Text></View>
        </View>
      </Page>
    </Document>
  );
}

export async function renderInvoiceBuffer(props: InvoicePdfProps): Promise<Buffer> {
  return renderToBuffer(<InvoicePdf {...props} />);
}
