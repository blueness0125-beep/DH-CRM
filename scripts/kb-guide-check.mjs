import assert from "node:assert/strict";
import { extract } from "../src/app/api/kb/guide.ts";
import { reconcile } from "../src/app/admin/kb/model.ts";
const base = {
  company: "예시생명",
  product: "건강플랜",
  start: "2020.01.01",
  end: "2050.01.01",
  status: "",
};
const contract = {
  ...base,
  page: 1,
  payment: "",
  monthly: "85,000원",
  status: "정상",
};
const row = {
  ...base,
  page: 2,
  category: "정액형",
  title: "일반암진단",
  amount: "1000만원",
  basis: "정액형",
};
const facts = { contracts: [contract], details: [row] };
const src = [
  [
    "전체 계약리스트",
    "월보험료",
    "예시생명 건강플랜 정상 2020.01.01 2050.01.01 85,000원",
  ],
  [
    "상품별 가입담보상세",
    "정액형 예시생명 건강플랜 일반암진단 1000만원 2020.01.01 2050.01.01",
  ],
];
const data = Buffer.from("%PDF-1.7 synthetic only").toString("base64");
let count = 0;
const out = await extract(data, async (req) => {
  count++;
  assert.equal(req.model, "gemini-2.5-flash-lite");
  assert.deepEqual(req.contents[1], {
    inlineData: { mimeType: "application/pdf", data },
  });
  return JSON.stringify(facts);
});
assert.deepEqual(out, facts);
assert.equal(count, 1);
const result = reconcile(src, out);
assert.equal(result.used, true);
assert.equal(result.data.items[0].value, 1000);
assert.equal(result.data.items[0].ok, false);
assert.equal(result.data.cards[0].verified, false);
for (const patch of [
  { amount: "2000만원" },
  { page: 9 },
  { title: "없는담보" },
])
  assert.equal(
    reconcile(src, { ...facts, details: [{ ...row, ...patch }] }).used,
    false,
  );
assert.equal(reconcile(src, { ...facts, details: [row, row] }).used, false);
for (const bad of [
  "not JSON",
  JSON.stringify({ ...facts, customer: "ignored" }),
  JSON.stringify({ ...facts, details: [] }),
])
  assert.equal(await extract(data, async () => bad), null);
assert.equal(
  await extract(data, async () => {
    throw Error("timeout");
  }),
  null,
);
console.log(
  "inline PDF, source bounds, unverified, duplicate, invalid and timeout PASS",
);
const measured = [
  [
    "전체 계약리스트",
    "회사명\t상품명\t계약상태\t보험시기\t보험종기\t월보험료",
    "예시생명\t건강A플랜\t정상\t2020.01.01\t2050.01.01\t85,000원",
  ],
  [
    "상품별 가입담보상세",
    "신정원담보명\t회사명\t상품명\t회사담보명\t가입금액\t보험시기\t보험종기",
    "정액형\t예시생명\t건강A플랜\t일반암진단\t1000만원\t2020.01.01\t2050.01.01",
  ],
];
const measuredResult = reconcile(measured, facts);
assert.equal(measuredResult.used, true);
assert.equal(measuredResult.data.cards[0].product, "건강A플랜");
assert.equal(measuredResult.data.items[0].contract, 0);
assert.equal(
  reconcile(
    [measured[0], [...measured[1], measured[1][2].replace("건강A", "건강B")]],
    facts,
  ).used,
  false,
);
console.log("measured product and ambiguous source PASS");
const uncertain = reconcile(measured, {
  ...facts,
  details: [{ ...row, basis: "실손형" }],
});
assert.equal(uncertain.data.items[0].basis, undefined);
assert.equal(uncertain.data.items[0].value, 1000);
console.log("unsupported model basis ignored PASS");
