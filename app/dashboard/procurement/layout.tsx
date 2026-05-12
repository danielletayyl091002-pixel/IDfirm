import Link from "next/link";
import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";

export default async function ProcurementLayout({ children }: { children: React.ReactNode }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  return (
    <div className="space-y-4">
      {/* Slice multi-role-audit (M2): mobile-first horizontal scroll
          instead of wrapping the procurement sub-nav. */}
      <nav className="flex gap-4 overflow-x-auto whitespace-nowrap border-b text-sm">
        <Link href="/dashboard/procurement/vendors" className="flex-shrink-0 pb-2 hover:border-b-2 hover:border-foreground">Vendors</Link>
        <Link href="/dashboard/procurement/purchase-orders" className="flex-shrink-0 pb-2 hover:border-b-2 hover:border-foreground">Purchase orders</Link>
        <Link href="/dashboard/procurement/goods-received" className="flex-shrink-0 pb-2 hover:border-b-2 hover:border-foreground">Goods received</Link>
        <Link href="/dashboard/procurement/supplier-invoices" className="flex-shrink-0 pb-2 hover:border-b-2 hover:border-foreground">Supplier invoices</Link>
        <Link href="/dashboard/procurement/payment-runs" className="flex-shrink-0 pb-2 hover:border-b-2 hover:border-foreground">Payment runs</Link>
      </nav>
      {children}
    </div>
  );
}
