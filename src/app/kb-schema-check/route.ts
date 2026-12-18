// Temporary synthetic-only release verification. No database client or user input.
import { createHash } from "node:crypto";
import { syntheticCheck } from "../api/kb/guide";
let receipt: ReturnType<typeof syntheticCheck> | undefined;
export async function POST(req: Request) {
  if (
    process.env.VERCEL_ENV !== "production" ||
    createHash("sha256")
      .update(req.headers.get("Authorization") ?? "")
      .digest("hex") !==
      "17655b4a7c722eb00921fca3972942b6dc30bf7e8ec4c8bb548ff63750782d83"
  )
    return new Response(null, { status: 404 });
  receipt ??= syntheticCheck();
  return Response.json(
    {
      release: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12),
      state: await receipt,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
