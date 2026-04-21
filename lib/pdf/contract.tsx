import * as React from "react";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica" },
  h1: { fontSize: 16, marginBottom: 8, fontWeight: 700 },
  body: { lineHeight: 1.5 },
});

export type ContractPdfProps = { title: string; renderedMarkdown: string };
export function ContractPdf({ title, renderedMarkdown }: ContractPdfProps) {
  return (
    <Document>
      <Page size="A4" style={s.page}>
        <Text style={s.h1}>{title}</Text>
        <View>{renderedMarkdown.split("\n").map((line, i) => <Text key={i} style={s.body}>{line}</Text>)}</View>
      </Page>
    </Document>
  );
}
export async function renderContractBuffer(props: ContractPdfProps): Promise<Buffer> {
  return renderToBuffer(<ContractPdf {...props} />);
}
