import assert from "node:assert/strict";
import { guide } from "../src/app/api/kb/guide.ts";
import { parse } from "../src/app/admin/kb/model.ts";
const columns = {
  H0: "C0",
  H1: "C1",
  H2: "C1",
  H3: "C2",
  H4: "C3",
  H5: "C2",
  H6: "C3",
  H7: "C2",
  H8: "C3",
  H9: "C4",
  H10: "C5",
};
let calls = 0;
const g = await guide(async (...args) => {
  calls++;
  assert.deepEqual(args, []);
  return JSON.stringify(columns);
});
assert.equal(calls, 1);
assert.equal(g.보험회사명, "회사명");
for (const wrong of [
  "bad",
  JSON.stringify({ ...columns, amount: 1 }),
  JSON.stringify({ ...columns, H0: "P9" }),
  JSON.stringify({ ...columns, H0: "C1" }),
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
