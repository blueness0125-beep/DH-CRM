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
const headers = Object.fromEntries(
  fixture.headers.map((key, i) => ["H" + i, key]),
);
const targets: Record<string, string> = Object.fromEntries(
  fixture.targets.map((key, i) => ["C" + i, key]),
);
const prompt =
  "Classify the synthetic Korean insurance header aliases. Return a JSON object mapping each H id to the closest C id of identical meaning, or REVIEW if unsure. Synthetic row context only. Never output row matches or values. " +
  JSON.stringify({
    headers,
    targets,
    policies: fixture.policies,
    benefits: fixture.benefits,
  });
const schema = z.record(z.string(), z.string());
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
        properties: Object.fromEntries(
          Object.keys(headers).map((h) => [
            h,
            { type: "string", enum: [...Object.keys(targets), "REVIEW"] },
          ]),
        ),
        required: Object.keys(headers),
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
    if (Object.keys(result).length !== fixture.headers.length) return null;
    for (const [id, key] of Object.entries(headers)) {
      if (result[id] === "REVIEW") continue;
      const target = targets[result[id]];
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
