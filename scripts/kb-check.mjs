// node --experimental-strip-types scripts/kb-check.mjs
import assert from "node:assert/strict"
import {parse,summary,defaults} from "../src/app/admin/kb/model.ts"
const b=parse([["계약 목록","예시보험 가상상품 정상 2025~2050 12,000원"],["보장분석 요약"],["가입담보","예시보험 가상상품","일반암진단 30000000원","항암방사선약물치료 500만원","요양병원 간병인 5만원","이륜차 특약"]])
assert.equal(b.cards.length,1)
assert.equal(summary(b,defaults).total,"미제공")
assert.deepEqual(b.items.map(x=>x.kind),[0,-1,-1,-1])
assert.equal(b.items[0].contract,0)
assert.equal(b.items[0].value,3000)
b.cards[0].verified=b.checked=b.items[0].ok=true
assert.equal(summary(b,defaults).rows[0][3],"충족")
assert.equal(summary(b,defaults).total,"12,000원")
b.cards[0].premium=null
assert.equal(summary(b,defaults).total,"미제공")
b.items[0].contract=-1
assert.equal(summary(b,defaults).rows[0][3],"확인 필요")
assert.ok(parse([["미지원"]]).warnings.length)
