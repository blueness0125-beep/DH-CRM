import assert from "node:assert/strict";
import { guide } from "../src/app/api/kb/guide.ts";
import { parse } from "../src/app/admin/kb/model.ts";
const columns = {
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
const matches = { B1: "P2", B2: "REVIEW", B3: "P1" };
let calls = 0;
const g = await guide(async (...args) => {
  calls++;
  assert.deepEqual(args, []);
  return JSON.stringify({ columns, ...matches });
});
assert.equal(calls, 1);
assert.equal(g.보험회사명, "회사명");
for (const wrong of [
  "bad",
  JSON.stringify({ columns, ...matches, amount: 1 }),
  JSON.stringify({ columns, ...matches, B2: "P9" }),
  JSON.stringify({ columns: { ...columns, 보험회사명: "상품명" }, ...matches }),
])
  assert.equal(await guide(async () => wrong), null);
assert.equal(
  await guide(async () => {
    throw Error("timeout");
  }),
  null,
);
const sheets = [
  [
    "전체 계약리스트",
    "보험회사명\t가입상품명\t계약시작일\t계약종료일\t계약상태",
    "가상사\t장기\t2020.01.01\t2040.01.01\t정상",
    "가상사\t장기\t2010.01.01\t2040.01.01\t정상",
  ],
  [
    "상품별 가입담보상세",
    "신정원담보명\t회사명\t상품명\t회사담보명\t가입금액\t보험시기\t보험종기",
    "정액형\t가상사\t장기\t일반암진단\t1000만원\t2010-01-01\t2040-01-01",
    "정액형\t가상사\t장기\t뇌혈관질환진단\t200만원\t\t",
  ],
];
assert.equal(parse(sheets).items[0].contract, -1);
const b = parse(sheets, g);
assert.deepEqual(
  b.items.map((x) => x.contract),
  [1, -1],
);
assert.equal(b.items[0].value, 1000);
assert.equal(b.items[0].ok, false);
console.log("synthetic guide, source matching, abstention, fallback PASS");
