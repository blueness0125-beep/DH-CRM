// node --experimental-strip-types scripts/kb-renewal-check.mjs
// Unit checks only. No network, server credentials or live records.
import assert from "node:assert/strict";
import { renewalAccess } from "../src/app/api/kb/renewal.ts";
const original = process.env.KB_RENEWAL_USER_IDS;
const row = {
  등록번호: "A",
  customer_id: "one",
  갱신일: "02-29",
  상태: "진행중",
};
function visible(data, error = null) {
  return {
    from(table) {
      assert.equal(table, "car_insurance_data");
      return this;
    },
    select() {
      return this;
    },
    eq(column, value) {
      assert.equal(value, row[column]);
      return this;
    },
    async single() {
      return { data, error };
    },
  };
}
const check = (data, user = "staff", error = null) =>
  renewalAccess(visible(data, error), user, "one", "A");
try {
  delete process.env.KB_RENEWAL_USER_IDS;
  assert.equal(await check(row), false);
  process.env.KB_RENEWAL_USER_IDS = "staff, second";
  assert.equal(await check(row), true);
  assert.equal(await check(row, "second"), true);
  assert.equal(await check(row, "other"), false);
  assert.equal(await check(null), false);
  assert.equal(await check(row, "staff", new Error("denied")), false);
  for (const patch of [
    { 등록번호: "B" },
    { customer_id: "two" },
    { 상태: "취소" },
    { 상태: "보류" },
    { 상태: null },
    { 갱신일: null },
    { 갱신일: "02-30" },
    { 갱신일: "00-03" },
  ])
    assert.equal(await check({ ...row, ...patch }), false);
} finally {
  if (original === undefined) delete process.env.KB_RENEWAL_USER_IDS;
  else process.env.KB_RENEWAL_USER_IDS = original;
}
