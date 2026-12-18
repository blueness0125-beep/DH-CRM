// Release receipt for the fixed synthetic fixture. Static generation only, no runtime calls.
import { guide } from "../api/kb/guide";
export const dynamic = "force-static";
export async function GET() {
  const release = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12);
  if (process.env.VERCEL_ENV !== "production" || !release)
    return Response.json({ state: "skipped" });
  const result = await guide();
  return Response.json({ release, state: result ? "validated" : "fallback" });
}
