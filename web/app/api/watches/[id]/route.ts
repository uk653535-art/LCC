import { NextResponse } from "next/server";
import { deleteRecord } from "@/lib/ledger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  const token = req.headers.get("x-delete-token") || "";
  const ok = await deleteRecord(id, token);
  if (!ok) {
    return NextResponse.json(
      { error: "Not found, or wrong delete token" },
      { status: 404 }
    );
  }
  return NextResponse.json({ ok: true });
}
