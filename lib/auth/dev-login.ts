"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { users, firms } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

const DEV_COOKIE_NAME = "id_ops_dev_firm";

function secret() {
  const s = process.env.AUTH_DEV_COOKIE_SECRET;
  if (!s) throw new Error("AUTH_DEV_COOKIE_SECRET is required");
  return s;
}

const SessionSchema = z.object({
  firmId: z.string().uuid(),
  userId: z.string().uuid(),
  name: z.string(),
  firmName: z.string(),
});
export type DevSession = z.infer<typeof SessionSchema>;

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function verify(payload: string, sig: string): boolean {
  const expected = sign(payload);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Called from a server component / middleware. Returns null when unauthenticated. */
export async function getDevSession(): Promise<DevSession | null> {
  const jar = await cookies();
  const raw = jar.get(DEV_COOKIE_NAME)?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig || !verify(payload, sig)) return null;
  try {
    const parsed = SessionSchema.parse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    return parsed;
  } catch {
    return null;
  }
}

/** Server action invoked from the login page or user-switcher dropdown. */
export async function loginAsDevUser(formData: FormData) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Dev login is disabled in production.");
  }
  const userId = z.string().uuid().parse(formData.get("userId"));
  const firmId = z.string().uuid().parse(formData.get("firmId"));

  // Bypass-RLS owner connection is fine here — we're resolving the profile
  // for a known (firmId, userId) and only storing the display name.
  const [user] = await db.select({ id: users.id, name: users.name, firmId: users.firmId }).from(users).where(eq(users.id, userId));
  const [firm] = await db.select({ id: firms.id, name: firms.name }).from(firms).where(eq(firms.id, firmId));
  if (!user || !firm || user.firmId !== firm.id) {
    throw new Error("Invalid user/firm pairing.");
  }
  const session: DevSession = { firmId: firm.id, userId: user.id, name: user.name, firmName: firm.name };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  const sig = sign(payload);
  const jar = await cookies();
  jar.set(DEV_COOKIE_NAME, `${payload}.${sig}`, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24,
  });
  redirect("/dashboard/library");
}

export async function logoutDevUser() {
  const jar = await cookies();
  jar.delete(DEV_COOKIE_NAME);
  redirect("/login");
}

/** All demo users across firms, used by the login page and the switcher. */
export async function listDevUsers() {
  // BYPASSRLS owner connection — we intentionally cross firms here.
  const rows = await db
    .select({
      userId: users.id,
      userName: users.name,
      userRole: users.role,
      firmId: firms.id,
      firmName: firms.name,
    })
    .from(users)
    .innerJoin(firms, eq(firms.id, users.firmId))
    .orderBy(firms.name, users.role, users.name);
  return rows;
}
