import { NextResponse } from "next/server";
import { loadDataset } from "@/lib/data/load";

// Full JSON backup of everything the user owns (as stored, money in minor units).
export async function GET() {
  const { ds, today, user } = await loadDataset();
  const body = JSON.stringify({ format: "vault-backup", version: 1, exportedAt: new Date().toISOString(), user: { id: user.id, email: user.email }, moneyUnit: "minor (1/100)", data: ds }, null, 2);
  return new NextResponse(body, {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="vault-backup-${today}.json"`, "Cache-Control": "no-store" },
  });
}
