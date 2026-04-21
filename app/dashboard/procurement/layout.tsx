import Link from "next/link";
import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";

export default async function ProcurementLayout({ children }: { children: React.ReactNode }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  return (
    <div className="space-y-4">
      <nav className="flex gap-4 border-b text-sm">
        <Link href="/dashboard/procurement/vendors" className="pb-2 hover:border-b-2 hover:border-foreground">Vendors</Link>
        <Link href="/dashboard/procurement/purchase-orders" className="pb-2 hover:border-b-2 hover:border-foreground">Purchase orders</Link>
        <Link href="/dashboard/procurement/goods-received" className="pb-2 hover:border-b-2 hover:border-foreground">Goods received</Link>
        <Link href="/dashboard/procurement/supplier-invoices" className="pb-2 hover:border-b-2 hover:border-foreground">Supplier invoices</Link>
        <Link href="/dashboard/procurement/payment-runs" className="pb-2 hover:border-b-2 hover:border-foreground">Payment runs</Link>
      </nav>
      {children}
    </div>
  );
}
