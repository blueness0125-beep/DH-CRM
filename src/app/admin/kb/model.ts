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
  page: z.number().int().positive(),
  contract: z.number().int(),
  kind: z.number().int().min(-1).max(7),
  value: amount.nullable(),
  ok: z.boolean(),
});
export type Item = z.infer<typeof item>;
export const body = z.object({
  cards: z.array(card),
  items: z.array(item),
  warnings: z.array(z.string()),
  checked: z.boolean(),
});
export type Body = z.infer<typeof body>;
export function summary(b: Body, r: number[][]) {
  const live = b.cards.filter((c) => c.verified && c.status === "유효");
  const paid = live.flatMap((c) => (c.premium === null ? [] : [c.premium]));
  const usable = (x: Item) =>
    x.ok &&
    x.kind >= 0 &&
    x.value !== null &&
    live.includes(b.cards[x.contract]);
  const rows = labels.map((label, i) => {
    const matched = b.items.filter((x) => x.kind === i);
    const sum = matched.filter(usable).reduce((s, x) => s + (x.value ?? 0), 0);
    const [lo, hi] = r[i];
    const state =
      !sum || matched.some((x) => !usable(x)) || !b.checked
        ? "확인 필요"
        : sum < lo
          ? "기준 미달"
          : hi && sum > hi
            ? "기준 상회"
            : "충족";
    return [
      label,
      r[i].join("–") + "만" + (i > 5 ? "/일" : ""),
      sum ? sum + "만" : "미확인",
      state,
    ];
  });
  return {
    rows,
    count: live.length,
    total: paid.length
      ? paid.reduce((a, b) => a + b).toLocaleString("ko-KR") + "원"
      : "미제공",
    pending:
      rows.filter((x) => x[3] === "확인 필요").length +
      b.cards.filter((c) => !c.verified).length +
      b.items.filter((x) => x.kind < 0 && !x.ok).length,
  };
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
      const m = s.match(/([\d.]+)\s*(만)?원\s*$/);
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
        value: m ? Number(m[1]) / (m[2] ? 1 : 10000) || null : null,
        ok: false,
      });
    }
  });
  if (!cards.length || !items.length)
    warnings.push("계약 또는 담보 미인식 · 원본 대조 후 직접 추가");
  return { cards, items, warnings, checked: false };
}
