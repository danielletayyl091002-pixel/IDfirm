import { notFound } from "next/navigation";
import { findFirmBySlug } from "@/lib/db/queries/leads";
import { IntakeForm } from "./intake-form";

export default async function IntakePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const firm = await findFirmBySlug(slug);
  if (!firm) notFound();

  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-semibold">Start your project with {firm.name}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Tell us about your space. We&apos;ll reply within 24 hours.
      </p>
      <IntakeForm slug={firm.slug} />
    </main>
  );
}
