import assert from "node:assert/strict";
import { parse, body, summary, defaults } from "../src/app/admin/kb/model.ts";
import { z } from "zod";
const list = [
  "전체 계약리스트",
  "회사명\t상품명\t보험시기\t보험종기\t계약상태\t증권번호\t월보험료\t납입상태",
  "예시생명\t안심 플랜\t2020.01.01\t2050.01.01\t정상\tTEST1234\t85,000원\t납입 중",
  "예시생명\t안심 플랜\t2010.01.01\t2050.01.01\t정상\tTEST5678\t60,000원\t납입 완료",
];
const detail = [
  "상품별 가입담보상세",
  "신정원담보명\t회사명\t상품명\t회사담보명\t가입금액\t보험시기\t보험종기",
  "정액형\t예시생명\t안심 플랜\t일반암진단\t1,000만원\t2020.01.01\t2050.01.01",
  "입원\t예시생명\t안심 플랜\t질병간병인사용\t10만 원 / 일\t2010.01.01\t2050.01.01",
  "실손형\t예시생명\t안심 플랜\t입원의료비\t500만원\t2010.01.01\t2050.01.01",
];
const b = body.parse(
  parse([list, [...detail, detail[2]], ["담보별 가입 현황", "입원 500만원"]]),
);
assert.deepEqual(
  b.items.map((x) => [x.contract, x.value, x.basis]),
  [
    [0, 1000, "정액형"],
    [1, 10, undefined],
    [1, null, "실손형"],
  ],
);
assert.equal(b.cards[0].ref, "••••1234");
assert.equal(summary(b, defaults).count, 0);
b.cards.forEach((c) => (c.verified = true));
b.items.forEach((x) => (x.ok = true));
b.checked = true;
const s = summary(b, defaults);
assert.deepEqual([s.count, s.total, s.short], [2, "85,000원", 2]);
assert.equal(
  parse([list, [...detail.slice(0, 2), detail[2].replace("2020", "2021")]])
    .items[0].contract,
  -1,
);
assert.equal(parse([detail]).items[0].contract, -1);
// Synthetic-only optional server diagnostic. No runtime customer text is accepted.
const facts = z
  .array(
    z
      .object({
        page: z.literal(2),
        row: z.number().int().min(3).max(5),
        contract: z.number().int().min(0).max(1),
      })
      .strict(),
  )
  .length(3);
const expected = b.items.map((x, i) => ({
  page: 2,
  row: i + 3,
  contract: x.contract,
}));
function verify(data) {
  assert.deepEqual(
    facts.parse(data).sort((a, b) => a.row - b.row),
    expected,
  );
}
verify(expected);
assert.throws(() => verify(expected.map((x) => ({ ...x, contract: 0 }))));
assert.throws(() => verify(expected.map((x) => ({ ...x, amount: 0 }))));
if (process.argv.includes("--synthetic-gemini")) {
  if (!process.env.GEMINI_API_KEY)
    throw Error("Synthetic Gemini diagnostic requires server configuration");
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const result = await ai.models.generateContent({
    model: "gemini-2.5-flash-lite",
    contents:
      "Match only exact insurer, product and start/end. Return JSON array {page:2,row:one-based detail line including title and header,contract:zero-based policy index}. " +
      JSON.stringify([
        list.map((x) =>
          x.split("\t").filter((_, i) => [0, 1, 2, 3].includes(i)),
        ),
        detail.map((x) =>
          x.split("\t").filter((_, i) => [1, 2, 5, 6].includes(i)),
        ),
      ]),
    config: { responseMimeType: "application/json", temperature: 0 },
  });
  verify(JSON.parse(result.text));
}
console.log("KB policy details passed");
