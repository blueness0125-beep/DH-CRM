import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

// Fixed synthetic schema only. No request argument, document, user or database values.
const aliases: Record<string, string> = {
  보험회사명: "회사명",
  가입상품명: "상품명",
  보험상품명: "상품명",
  계약시작일: "보험시기",
  계약종료일: "보험종기",
  보장개시일: "보험시기",
  보장종료일: "보험종기",
  보험개시일: "보험시기",
  보험만기일: "보험종기",
  계약현황: "계약상태",
  보험사담보명: "회사담보명",
};
const fixture = {
  headers: Object.keys(aliases),
  targets: [...new Set(Object.values(aliases))],
  policies: [
    ["P1", "S1", "T1", "D1", "D3"],
    ["P2", "S1", "T1", "D2", "D3"],
  ],
  benefits: [
    ["B1", "S1", "T1", "D2", "D3"],
    ["B2", "S1", "T1", "?", "D3"],
    ["B3", "S1", "T1", "D1", "D3"],
  ],
};
const prompt =
  "Map Korean headers to their canonical targets by meaning. Use REVIEW when unsure. Return one property per header in columns. Independently, for each benefit B1, B2, B3 return the policy ID whose tokens at positions 2 through 5 are identical to the benefit tokens. Ignore each row's first element (its own ID). Any '?' in a benefit always means REVIEW. " +
  JSON.stringify(fixture);
const schema = z
  .object({
    columns: z.record(z.string(), z.string()),
    B1: z.literal("P2"),
    B2: z.literal("REVIEW"),
    B3: z.literal("P1"),
  })
  .strict();
const policyChoice = { type: "string", enum: ["P1", "P2", "REVIEW"] };
async function generate() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("unconfigured");
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 10000, retryOptions: { attempts: 1 } },
  });
  const result = await ai.models.generateContent({
    model: "gemini-2.5-flash-lite",
    contents: prompt,
    config: {
      temperature: 0,
      maxOutputTokens: 800,
      responseMimeType: "application/json",
      abortSignal: AbortSignal.timeout(10500),
      responseJsonSchema: {
        type: "object",
        properties: {
          columns: {
            type: "object",
            properties: Object.fromEntries(
              fixture.headers.map((h) => [
                h,
                { type: "string", enum: [...fixture.targets, "REVIEW"] },
              ]),
            ),
            required: fixture.headers,
          },
          B1: policyChoice,
          B2: policyChoice,
          B3: policyChoice,
        },
        required: ["columns", "B1", "B2", "B3"],
      },
    },
  });
  return result.text;
}
export async function guide(request = generate) {
  try {
    const text = await request();
    if (!text || text.length > 4096) return null;
    const result = schema.parse(JSON.parse(text));
    const columns: Record<string, string> = {};
    if (Object.keys(result.columns).length !== fixture.headers.length)
      return null;
    for (const key of fixture.headers) {
      const target = result.columns[key];
      if (target === "REVIEW") continue;
      if (target !== aliases[key]) return null;
      columns[key] = target;
    }
    return Object.keys(columns).length ? columns : null;
  } catch {
    return null;
  }
}
// All users receive the same public vocabulary. Coalesce concurrent calls.
let cached: ReturnType<typeof guide> | undefined;
let expires = 0;
export function getGuide() {
  if (!cached || Date.now() > expires) {
    expires = Date.now() + 60000;
    cached = guide().then((result) => {
      if (result) expires = Date.now() + 3600000;
      return result;
    });
  }
  return cached;
}

// Fixed input diagnostic. Never expose errors, headers, response text or configuration.
export async function syntheticCheck() {
  if (!process.env.GEMINI_API_KEY) return "unconfigured";
  try {
    const text = await generate();
    if (!text) return "empty";
    if (await guide(async () => text)) return "validated";
    const json = JSON.parse(text);
    if (!schema.safeParse(json).success) return "format";
    return "mapping";
  } catch (e) {
    if (e instanceof SyntaxError) return "format";
    if (
      e instanceof Error &&
      (e.name === "AbortError" || e.name === "TimeoutError")
    )
      return "timeout";
    if (
      e &&
      typeof e === "object" &&
      "status" in e &&
      [400, 401, 403, 404, 429, 500, 503].includes(Number(e.status))
    )
      return "provider-" + Number(e.status);
    return "transport";
  }
}
