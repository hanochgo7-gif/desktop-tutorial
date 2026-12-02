"use server";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { fail, mutate, validate, type ActionResult } from "@/lib/data/action-utils";

const createSchema = z.object({
  accountId: z.uuid("יש לבחור חשבון"),
  label: z.string().trim().max(60).optional().transform((v) => v || null),
});

/** Creates a personal SMS-capture code. The code is returned once; only its SHA-256 hash is stored. */
export async function createIngestToken(input: z.input<typeof createSchema>): Promise<ActionResult<{ token: string }>> {
  const v = validate(createSchema, input);
  if (!v.ok) return v.result;
  const token = "vlt_" + randomBytes(24).toString("base64url");
  const hash = createHash("sha256").update(token, "utf8").digest("hex");
  return mutate<{ token: string }>(async (sb) => {
    const { error } = await sb.from("ingest_tokens").insert({ token_hash: hash, account_id: v.data.accountId, label: v.data.label });
    if (error) return fail(error);
    return { ok: true, message: "הקוד נוצר", data: { token } };
  });
}

export async function revokeIngestToken(id: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "מזהה לא תקין" };
  return mutate(async (sb) => {
    const { error } = await sb.from("ingest_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    return error ? fail(error) : { ok: true, message: "הקוד בוטל. הודעות עם הקוד הזה לא יירשמו יותר." };
  });
}
