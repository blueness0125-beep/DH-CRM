// Temporary release check restricted to one exact synthetic artifact.
import { createHash } from "node:crypto";
import { extract } from "../api/kb/guide";
export const maxDuration = 60;
let run: ReturnType<typeof extract> | undefined;
export async function POST(req: Request) {
  if (
    process.env.VERCEL_ENV !== "production" ||
    createHash("sha256")
      .update(req.headers.get("Authorization") ?? "")
      .digest("hex") !==
      "27d823808450c4bf4612ef25ee1f6626d19e149756874c50c1e8042941403d89" ||
    req.headers.get("content-length") !== "85726"
  )
    return new Response(null, { status: 404 });
  const bytes = Buffer.from(await req.arrayBuffer());
  if (
    createHash("sha256").update(bytes).digest("hex") !==
    "93c3f4bacc5f97d5dcf7983f2dab75f5557606a9a3f82fb55479b980c840015e"
  )
    return new Response(null, { status: 404 });
  run ??= extract(bytes.toString("base64"));
  return Response.json(
    {
      release: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12),
      facts: await run,
    },
    { headers: { "Cache-Control": "private,no-store" } },
  );
}
