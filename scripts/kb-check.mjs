// node --experimental-strip-types scripts/kb-check.mjs
import assert from "node:assert/strict";
import { parse, summary, defaults } from "../src/app/admin/kb/model.ts";
const b = parse([
  ["계약 목록", "예시보험 가상상품 정상 2025~2050 12,000원"],
  ["보장분석 요약"],
  [
    "가입담보",
    "예시보험 가상상품",
    "일반암진단 30000000원",
    "항암방사선약물치료 500만원",
    "요양병원 간병인 5만원",
    "이륜차 특약",
  ],
]);
assert.equal(b.cards.length, 1);
assert.equal(summary(b, defaults).total, "미제공");
assert.deepEqual(
  b.items.map((x) => x.kind),
  [0, -1, -1, -1],
);
assert.equal(b.items[0].contract, 0);
assert.equal(b.items[0].value, 3000);
b.cards[0].payment = "납입 중";
b.cards[0].verified = b.checked = b.items[0].ok = true;
assert.equal(
  summary(b, defaults).rows.find((x) => x[0] === "일반암 진단")[3],
  "충족",
);
assert.equal(summary(b, defaults).total, "12,000원");
b.cards[0].premium = null;
assert.equal(summary(b, defaults).total, "미제공");
b.items[0].contract = -1;
assert.equal(
  summary(b, defaults).rows.find((x) => x[0] === "일반암 진단")[3],
  "확인 필요",
);
assert.ok(parse([["미지원"]]).warnings.length);
b.asOf = "2026-09-01";
b.items[0].contract = 0;
b.items[0].value = 1800;
const c = b.cards[0];
c.premium = 12000;
const check = () => summary(b, defaults);
for (const payment of ["납입 완료", "납입기간 만료", "납입면제"]) {
  c.payment = payment;
  assert.equal(check().count, 1);
  assert.equal(check().total, "미제공");
  assert.equal(check().short, 1);
  assert.equal(check().pending, 7);
  assert.equal(check().rows[0][4], "1,200만");
}
for (const status of ["만기", "종료", "실효", "해지", "미확인"]) {
  c.status = status;
  assert.equal(check().count, 0);
  assert.equal(check().short, 0);
}
c.status = "유효";
c.period = "2020.01.01 ~ 2026.08.31";
assert.equal(check().count, 0);
c.period = "2020.01.01 ~ 2026.09.01";
assert.equal(check().count, 1);
c.status = "일부 특약";
assert.equal(check().short, 0);
b.items[0].cover = "유효";
assert.equal(check().short, 1);
b.items[0].period = "2020~2023";
assert.equal(check().short, 0);
for (const amount of [
  "10만원/일",
  "10만 원 / 일",
  "100,000원/일",
  "100,000 원 / 일",
]) {
  const raw = "질병간병인사용 " + amount;
  const [x] = parse([["가입담보", raw]]).items;
  assert.equal(x.value, 10);
  assert.equal(x.kind, 7);
  assert.equal(x.raw, raw);
  assert.equal(x.ok, false);
}
for (const raw of [
  "질병간병인사용 10만원/년",
  "질병간병인사용 연 1회 10만원",
  "질병간병인사용 180일",
  "질병간병인사용 10만원",
  "일반암진단 10만원/일",
  "물리치료 30회 5만원",
  "질병간병인사용 10만원/일 20만원/일",
]) {
  assert.equal(parse([["가입담보", raw]]).items[0].value, null, raw);
}
