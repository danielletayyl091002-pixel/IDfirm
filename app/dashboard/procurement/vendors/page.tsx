import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listVendors } from "@/lib/db/queries/vendors";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { VendorsClient } from "./client";

export default async function VendorsPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const rows = await listVendors(s.firmId);
  return <VendorsClient initialRows={rows} />;
}

export { Table, TableBody, TableCell, TableHead, TableHeader, TableRow };
