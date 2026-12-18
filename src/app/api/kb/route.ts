import { extract } from "./guide";
import { renewalAccess } from "./renewal";
import { createClient } from "@/lib/supabase/server";
import { createClient as admin } from "@supabase/supabase-js";
import { body, rules, defaults } from "@/app/admin/kb/model";
import { z } from "zod";
export const maxDuration = 60;
export async function POST(req: Request) {
  const multipart = req.headers
    .get("content-type")
    ?.startsWith("multipart/form-data;");
  const fail = (status = 403) => new Response(null, { status });
  if (
    process.env.NEXT_PUBLIC_KB_REVIEW !== "1" ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY ||
    (!multipart && req.headers.get("content-type") !== "application/json") ||
    new URL(req.headers.get("origin") || "https://invalid.invalid").host !==
      req.headers.get("host")
  )
    return fail();
  const sb = await createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return fail();

  if (
    Number(req.headers.get("content-length")) > (multipart ? 3900000 : 800000)
  )
    return fail(413);
  const form = multipart ? await req.formData().catch(() => null) : null;
  const metadata = multipart ? form?.get("metadata") : await req.text();
  if (typeof metadata !== "string") return fail(400);
  if (Buffer.byteLength(metadata) > 800000) return fail(413);
  const x = await Promise.resolve(metadata)
    .then((s) => JSON.parse(s))
    .catch(() => null);
  if (!x || typeof x !== "object" || "source" in x) return fail(400);
  const upload = form?.get("pdf");

  if (!z.uuid().safeParse(x.id).success) return fail();
  const { data: c } = await sb
    .from("customers")
    .select("name")
    .eq("id", x.id)
    .single();
  if (!c) return fail();
  const db = admin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
  const { data: a, error: accessError } = await db
    .from("kb_access")
    .select("*")
    .eq("customer", x.id)
    .maybeSingle();
  if (accessError) return fail();
  const manual = a && (a.editor === user.id || a.reviewer === user.id);
  if ("renewal" in x) {
    // A manual assignment remains a narrower ACL on an existing pilot case.
    if ((a && !manual) || !(await renewalAccess(sb, user.id, x.id, x.renewal)))
      return fail();
  } else if (!manual) return fail();
  const canManageRules = process.env.KB_RULE_ADMIN_ID === user.id;
  const query = () =>
    db
      .from("kb_cases")
      .select("revision,report,stage")
      .eq("customer", x.id)
      .maybeSingle();
  const { data: d, error } = await query();
  if (error) return fail(503);
  if (x.action === "analyze" && d) return fail(409);
  let source = "";
  if (multipart) {
    if (d || !["정리 중", "검토 요청", "analyze"].includes(x.action))
      return fail();
    if (
      !upload ||
      typeof upload === "string" ||
      upload.type !== "application/pdf" ||
      form?.getAll("pdf").length !== 1
    )
      return fail(415);
    if (upload.size > 3000000) return fail(413);
    const bytes = Buffer.from(await upload.arrayBuffer());
    if (
      bytes.subarray(0, 5).toString() !== "%PDF-" ||
      !bytes.subarray(-1024).includes("%%EOF")
    )
      return fail(415);
    source = bytes.toString("base64");
  }
  const { data: r, error: e } = await db
    .from("kb_rules")
    .select("version,rules")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (e) return fail(503);
  const current = r ?? { version: 0, rules: defaults };
  const json = (v: unknown) =>
    Response.json(v, { headers: { "Cache-Control": "private,no-store" } });
  if (x.action === "analyze") {
    if (!multipart || !source) return fail(400);
    return json({ facts: await extract(source) });
  }
  if (x.action === "load")
    return json({ name: c.name, canManageRules, d, current });
  if (x.action === "source") {
    const { data: s } = await db
      .from("kb_cases")
      .select("source")
      .eq("customer", x.id)
      .single();
    return s
      ? new Response(Buffer.from(s.source, "base64"), {
          headers: {
            "Content-Type": "application/pdf",
            "Cache-Control": "private,no-store",
            "Content-Disposition": 'inline; filename="original.pdf"',
            "Content-Security-Policy": "sandbox",
          },
        })
      : fail();
  }
  if (x.action === "rules") {
    if (!canManageRules) return fail();
    if (!rules.safeParse(x.rules).success) return fail(400);
    if (current.version !== x.version) return fail(409);
    const { error } = await db
      .from("kb_rules")
      .insert({ rules: x.rules, author: user.id });
    return error ? fail(409) : json(true);
  }
  const stage = x.action;
  if (x.revision !== (d?.revision ?? 0)) return fail(409);
  let report = d?.report;
  if (d?.stage === "검토 요청") {
    if (!["수정 요청", "그대로 유지", "제안서 생성"].includes(stage))
      return fail();
    report = { ...report, note: String(x.note ?? "").slice(0, 500) };
  } else {
    if (
      (d && !["정리 중", "수정 요청"].includes(d.stage)) ||
      !["정리 중", "검토 요청"].includes(stage) ||
      x.version !== current.version
    )
      return fail(409);
    const parsed = body.safeParse(x.body);
    if (!parsed.success) return fail(400);
    const b = parsed.data;
    if (
      stage === "검토 요청" &&
      (!b.checked ||
        !b.cards.length ||
        b.cards.some((c) => !c.verified || !c.company || !c.product) ||
        b.items.some(
          (i) => !i.ok || (i.kind >= 0 && (!b.cards[i.contract] || !i.value)),
        ))
    )
      return fail(422);
    report = {
      ...b,
      ...current,
      asOf: new Date(Date.now() + 32400000).toISOString().slice(0, 10),
    };
  }
  const values = {
    stage,
    report,
    actor: user.id,
    updated_at: new Date().toISOString(),
  };
  if (!d && !source) return fail(400);
  const result = d
    ? await db
        .from("kb_cases")
        .update({ ...values, revision: d.revision + 1 })
        .eq("customer", x.id)
        .eq("revision", d.revision)
        .select("revision")
        .single()
    : await db.from("kb_cases").insert({ ...values, customer: x.id, source });
  return result.error ? fail(409) : json(true);
}
