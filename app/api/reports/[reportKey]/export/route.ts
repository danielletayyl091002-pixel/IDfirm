import { NextRequest, NextResponse } from "next/server";
import { getDevSession } from "@/lib/auth/dev-login";
import { lastNDays } from "@/lib/reports/date-ranges";
import { REPORT_KEYS, type ReportKey } from "@/lib/reports/types";
import { runPipelineReport } from "@/lib/reports/pipeline";
import { runQuoteWinRateReport } from "@/lib/reports/quote-win-rate";
import { runArAgingReport } from "@/lib/reports/ar-aging";
import { runProjectMarginReport } from "@/lib/reports/project-margin";
import { runDesignerProductivityReport } from "@/lib/reports/designer-productivity";
import {
  pipelineToCsv, quoteWinRateToCsv, arAgingToCsv, projectMarginToCsv, designerProductivityToCsv,
} from "@/lib/reports/csv";

export async function GET(req: NextRequest, { params }: { params: Promise<{ reportKey: string }> }) {
  const s = await getDevSession();
  if (!s) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { reportKey } = await params;
  if (!REPORT_KEYS.includes(reportKey as ReportKey)) return NextResponse.json({ error: "unknown_report" }, { status: 400 });

  const fromIso = req.nextUrl.searchParams.get("from");
  const toIso = req.nextUrl.searchParams.get("to");
  const range = fromIso && toIso ? { fromIso, toIso } : lastNDays(90);

  let csv: string;
  try {
    switch (reportKey as ReportKey) {
      case "pipeline": { const r = await runPipelineReport(s.firmId, range); csv = pipelineToCsv(r.data); break; }
      case "quote_win_rate": {
        const propertyType = req.nextUrl.searchParams.get("propertyType") ?? undefined;
        const r = await runQuoteWinRateReport(s.firmId, range, { propertyType });
        csv = quoteWinRateToCsv(r.data.rows);
        break;
      }
      case "ar_aging": { const r = await runArAgingReport(s.firmId, range); csv = arAgingToCsv(r.data.buckets, r.data.byClient); break; }
      case "project_margin": { const r = await runProjectMarginReport(s.firmId, range); csv = projectMarginToCsv(r.data.rows); break; }
      case "designer_productivity": { const r = await runDesignerProductivityReport(s.firmId, range); csv = designerProductivityToCsv(r.data.rows); break; }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${reportKey}.csv"`,
    },
  });
}
