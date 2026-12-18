import { z } from "zod";
export const labels = [
  "일반암 진단",
  "뇌혈관질환 진단",
  "허혈성심장질환 진단",
  "암주요치료",
  "비급여 암주요치료",
  "특정·주요 순환계 치료",
  "상해 간병인",
  "질병 간병인",
];
export const defaults = [
  [3000],
  [2000],
  [2000],
  [1000, 2000],
  [3000, 5000],
  [1000, 3000],
  [15],
  [15],
];
const amount = z.number().finite().positive().max(1e9);
export const rules = z
  .array(z.array(amount).min(1).max(2))
  .length(8)
  .refine((a) =>
    a.every(([lo, hi], i) => (defaults[i].length === 1 ? !hi : hi >= lo)),
  );
export const card = z.object({
  company: z.string(),
  payment: z
    .enum(["납입 중", "납입 완료", "납입기간 만료", "납입면제", "확인 필요"])
    .optional(),
  payTerm: z.string().optional(),
  history: z.string().optional(),
  product: z.string(),
  status: z.string(),
  period: z.string(),
  premium: z.number().int().nonnegative().nullable(),
  page: z.number().int().positive(),
  verified: z.boolean(),
});
export type Card = z.infer<typeof card>;
export const item = z.object({
  raw: z.string(),
  cover: z.enum(["유효", "종료", "확인 필요"]).optional(),
  period: z.string().optional(),
  page: z.number().int().positive(),
  contract: z.number().int(),
  kind: z.number().int().min(-1).max(7),
  value: amount.nullable(),
  ok: z.boolean(),
});
export type Item = z.infer<typeof item>;
export const body = z.object({
  asOf: z.string().optional(),
  cards: z.array(card),
  items: z.array(item),
  warnings: z.array(z.string()),
  checked: z.boolean(),
});
export type Body = z.infer<typeof body>;
export function today() {
  return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
}
function dates(period: string, day: string) {
  const parts = period
    .trim()
    .match(
      /^(\d{4}(?:[./-]\d{1,2}){0,2})\s*[~〜–]\s*(\d{4}(?:[./-]\d{1,2}){0,2})$/,
    );
  if (!parts) return "확인 필요";
  const bounds = parts.slice(1).map((t) => t.split(/[./-]/).map(Number));
  const now = day.split("-").map(Number);
  const cmp = bounds.map((a) => {
    const [y, m = 1, d = 1] = a;
    const date = new Date(Date.UTC(y, m - 1, d));
    if (
      date.getUTCFullYear() !== y ||
      date.getUTCMonth() + 1 !== m ||
      date.getUTCDate() !== d
    )
      return NaN;
    return a.reduce((n, v, i) => n || v - now[i], 0);
  });
  if (cmp.some(Number.isNaN) || cmp.some((v, i) => !v && bounds[i].length < 3))
    return "확인 필요";
  if (cmp[0] > 0) return "시작 전";
  if (cmp[1] < 0) return "기간 경과";
  return "보장 중";
}
export function summary(b: Body, r: number[][]) {
  const day = b.asOf ?? today();
  const cards = b.cards.map((c, index) => {
    const state = !c.verified
      ? "미검증"
      : /^(종료|해지|실효|보장 만료|계약 종료)$/.test(c.status)
        ? "종료·실효"
        : /^(유효|정상|유지|보장 중|일부 특약)$/.test(c.status)
          ? dates(c.period, day)
          : "확인 필요";
    const active = state === "보장 중";
    const stopped = ["납입 완료", "납입기간 만료", "납입면제"].includes(
      c.payment ?? "",
    );
    const cost =
      active && !stopped && c.payment !== "확인 필요" ? c.premium : null;
    return {
      ...c,
      index,
      state,
      active,
      cost,
      display: stopped
        ? "현재 납입 없음"
        : cost === null
          ? "미표시"
          : cost.toLocaleString("ko-KR") + "원",
    };
  });
  const live = cards.filter((c) => c.active);
  const paid = live.flatMap((c) => (c.cost === null ? [] : [c.cost]));
  const rows = labels.map((label, i) => {
    const matched = b.items.filter((x) => x.kind === i && x.cover !== "종료");
    let uncertain = !b.checked,
      won = 0;
    const reasons = matched.map((x) => {
      const c = cards[x.contract];
      const valid =
        c?.active &&
        x.ok &&
        x.value !== null &&
        x.cover !== "확인 필요" &&
        (c.status !== "일부 특약" || x.cover === "유효") &&
        (!x.period || dates(x.period, day) === "보장 중");
      if (valid) won += Math.round(x.value! * 10000);
      else uncertain = true;
      return x.page + "쪽 " + (valid ? "인정" : "상태·기간·연결 확인");
    });
    const sum = won / 10000,
      [lo, hi] = r[i],
      unit = i > 5 ? "만/일" : "만";
    const state =
      !won || uncertain
        ? "확인 필요"
        : sum < lo
          ? "기준 미달"
          : hi && sum > hi
            ? "기준 상회"
            : "충족";
    const fmt = (n: number) =>
      n.toLocaleString("ko-KR", { maximumFractionDigits: 4 });
    return [
      label,
      r[i].map(fmt).join("–") + unit,
      sum ? fmt(sum) + unit : "미확인",
      state,
      state === "기준 미달"
        ? fmt((Math.round(lo * 10000) - won) / 10000) + unit
        : "—",
      !b.checked
        ? "원본 대조 전"
        : reasons.join(" · ") || "유효 담보 근거 미확인",
    ];
  });
  const order = ["기준 미달", "확인 필요", "충족", "기준 상회"];
  rows.sort(
    (a, b) =>
      order.indexOf(a[3]) - order.indexOf(b[3]) ||
      (a[3] === "기준 미달"
        ? parseFloat(b[4].replaceAll(",", "")) -
          parseFloat(a[4].replaceAll(",", ""))
        : 0),
  );
  return {
    day,
    live,
    other: cards.filter((c) => !c.active),
    rows,
    count: live.length,
    total: paid.length
      ? paid.reduce((a, b) => a + b).toLocaleString("ko-KR") + "원"
      : "미제공",
    pending: rows.filter((x) => x[3] === "확인 필요").length,
    short: rows.filter((x) => x[3] === "기준 미달").length,
  };
}

// Amounts are in 만원. Preserve the unmodified source line and refuse mixed bases.
export function benefit(raw: string, kind: number) {
  const text = raw.replace(/\s+/g, "");
  const m = text.match(
    /(?:^|[^\d.,+-])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(만)?원(\/일)?$/,
  );
  if (
    !m ||
    /물리치료|건당|회당|연간|연\d|년당|월당|매월|매년|\/년|\/연|\/월/.test(text)
  )
    return null;
  const prefix = text.slice(0, text.length - m.slice(1).join("").length);
  if (/\d만?원|\d(?:회|건)/.test(prefix)) return null;
  const daily = !!m[4] || /일당|1일당/.test(prefix);
  if (daily !== (kind === 6 || kind === 7)) return null;
  const won =
    Number(m[1].replaceAll(",", "") + (m[2] ?? "")) * (m[3] ? 10000 : 1);
  return Number.isSafeInteger(won) && won > 0 ? won / 10000 : null;
}
export function parse(pages: string[][]): Body {
  const cards: Card[] = [],
    items: Item[] = [],
    warnings: string[] = [];
  let section = "",
    contract = -1;
  pages.forEach((lines, p) => {
    const header = lines.slice(0, 10).join("").replace(/\s/g, "");
    if (/가입담보|담보명.*가입금액/.test(header)) section = "detail";
    else if (/계약목록|계약현황|보험사.*상품명/.test(header)) section = "list";
    else if (/요약|보장분석결과/.test(header)) section = "summary";
    else {
      section = "";
      warnings.push(p + 1 + "쪽 서식 확인");
      return;
    }
    contract = -1;
    for (const raw of lines) {
      const s = raw.replace(/,/g, "");
      if (section === "list") {
        const m = s.match(
          /(\S+(?:보험|화재|생명))\s+(.+?)\s+(정상|유효|만기|해지|유지)\s+(.+?)\s+(\d+)\s*원$/,
        );
        if (m)
          cards.push({
            company: m[1],
            product: m[2],
            status: ["정상", "유지"].includes(m[3]) ? "유효" : m[3],
            period: m[4],
            premium: +m[5],
            page: p + 1,
            verified: false,
            payment: "확인 필요",
          });
        else if (/보험|생명|화재|원$/.test(s))
          warnings.push(p + 1 + "쪽 계약행 확인 · " + raw);
      }
      if (section !== "detail") continue;
      const matches = cards.filter(
        (c) => s.includes(c.product) && s.includes(c.company),
      );
      if (matches.length || /보험사|상품명|계약번호/.test(s))
        contract = matches.length === 1 ? cards.indexOf(matches[0]) : -1;
      const m = /원/.test(s);
      if (!m && !/특약|진단|치료|간병/.test(s)) continue;
      const name = s.replace(/\s/g, "");
      const kind = /요양병원|통합서비스|항암방사선|항암약물|이륜차/.test(name)
        ? -1
        : [
            /일반암진단/,
            /뇌혈관질환진단/,
            /허혈성심장질환진단/,
            /^(?!.*비급여).*암주요치료/,
            /비급여암주요치료/,
            /(특정|주요)순환계.*치료/,
            /상해.*간병인사용/,
            /질병.*간병인사용/,
          ].findIndex((re) => re.test(name));
      items.push({
        raw,
        page: p + 1,
        contract,
        kind,
        value: benefit(raw, kind),
        ok: false,
      });
    }
  });
  if (!cards.length || !items.length)
    warnings.push("계약 또는 담보 미인식 · 원본 대조 후 직접 추가");
  return { cards, items, warnings, checked: false };
}
