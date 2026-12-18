// Export the synthetic review (1,000만 stroke gap, 5만/day care gap).
// node scripts/kb-pdf-check.mjs path/to/export.pdf   (requires Poppler)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import { resolve } from "node:path";
const path = resolve(process.argv[2]);
const run = (cmd, ...args) => execFileSync(cmd, args, {encoding:"utf8"});
const info = run("pdfinfo",path);
const text = run("pdftotext","-layout",path,"-");
assert.match(info,/Pages:\s+[12]\s/);
assert.match(info,/\(A4\)/);
assert.doesNotMatch(text,/사무실\s*기준/);
assert.match(text,/제안 기준 v\d+/);
assert.equal(text.match(/제안 기준/g)?.length,4);
assert.match(run("pdffonts",path),/NanumGothic.*yes\s+yes\s+yes/);
assert(statSync(path).size<1000000);
for (const phrase of ["건강보장 점검 제안서","먼저 확인할 보완 항목","추가 확인이 필요한 보장","현재 보장 중인 계약","납입 완료","85,000원"]) assert(text.includes(phrase),phrase);
assert.match(text,/뇌혈관질환 진단\s+1,000만\s+2,000만\s+1,000만/);
assert.match(text,/질병 간병인\s+10만\/일\s+15만\/일\s+5만\/일/);
assert.doesNotMatch(text,/\uFFFD|\u0000/u);
console.log("PDF OK",statSync(path).size);
