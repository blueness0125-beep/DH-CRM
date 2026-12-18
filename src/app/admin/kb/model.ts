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
  ref: z
    .string()
    .regex(/^••••[A-Za-z0-9]{1,4}$/)
    .optional(),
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
  category: z.string().optional(),
  title: z.string().optional(),
  face: z.string().optional(),
  basis: z.enum(["정액형", "실손형"]).optional(),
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
function classify(name: string) {
  return /요양병원|통합서비스|항암방사선|항암약물|이륜차/.test(name)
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
}
export function parse(pages: string[][], guide?: Record<string, string>): Body {
  if (
    pages.some((page) =>
      /전체계약리스트|상품별가입담보상세|신정원담보명/.test(
        page.slice(0, 12).join("").replace(/\s/g, ""),
      ),
    )
  )
    return tables(pages, guide);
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
      const kind = classify(name);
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

// A tab represents a measured PDF column. Never carry the previous contract across rows.
const compact = (s: string) => s.replace(/\s/g, "");
const dateToken = /\b(?:19|20|21)\d\d(?:[./-]\d{1,2}){1,2}\b/g;
const money =
  /(?:^|\s)([\d,]+(?:\.\d+)?\s*(?:만\s*)?원(?:\s*\/\s*(?:일|년|회|월))?)(?=\s|$)/g;
function tables(pages: string[][], guide?: Record<string, string>): Body {
  const cards: Card[] = [],
    items: Item[] = [],
    warnings: string[] = [];
  const rows: { raw: string; page: number; fields: Record<string, string> }[] =
    [];
  const warn = (page: number, msg: string) => warnings.push(page + "쪽 " + msg);
  pages.forEach((lines, p) => {
    const page = p + 1,
      head = compact(lines.slice(0, 12).join(""));
    if (
      /담보별가입현황/.test(head) &&
      !/상품별가입담보상세|전체계약리스트/.test(head)
    )
      return;
    const detail = /상품별가입담보상세|신정원담보명/.test(head);
    if (!detail && !/전체계약리스트|계약목록|계약현황/.test(head)) {
      warn(page, "서식 확인");
      return;
    }
    let headers: string[] = [];
    for (const raw of lines) {
      const cols = raw.split("\t").map((x) => x.trim());
      if (
        /상품명/.test(compact(raw)) &&
        /회사명|보험사|보험회사/.test(compact(raw))
      ) {
        headers = cols.map(compact);
        if (guide) {
          const mapped = headers.map((h) =>
            Object.hasOwn(guide, h) ? guide[h] : h,
          );
          if (new Set(mapped).size === mapped.length) headers = mapped;
          else warn(page, "중복 열 · 원본 확인");
        }
        continue;
      }
      const fields: Record<string, string> =
        headers.length === cols.length && cols.length > 1
          ? Object.fromEntries(headers.map((h, i) => [h, cols[i]]))
          : {};
      if (!raw.trim() || /전체\s*계약리스트|상품별\s*가입담보상세/.test(raw))
        continue;
      if (detail) {
        if (
          fields.회사담보명 ||
          fields.신정원담보명 ||
          /원|특약|진단|치료|간병|상해|질병|\d{4}[./-]/.test(raw)
        )
          rows.push({ raw, page, fields });
        continue;
      }
      const company =
        fields.회사명 ||
        fields.보험회사 ||
        fields.보험사 ||
        raw.match(/(?:^|\s)(\S+(?:보험|생명|화재|손보|생보|공제))(?=\s)/)?.[1];
      const product =
        fields.상품명 ||
        (company
          ? raw
              .split(company)[1]
              ?.trim()
              .split(
                /\s+(?=정상|유효|유지|해지|만기|실효|납입|월납|\d{4}[./-]|\d[\d,]+원)/,
              )[0]
          : "");
      if (!company || !product) {
        if (/보험|생명|화재|원|\d{4}[./-]/.test(raw)) warn(page, "계약행 확인");
        continue;
      }
      const dates = raw.match(dateToken) ?? [];
      const period =
        fields.보험기간 ||
        fields.보장기간 ||
        (fields.보험시기 && fields.보험종기
          ? fields.보험시기 + " ~ " + fields.보험종기
          : dates.length === 2
            ? dates.join(" ~ ")
            : "");
      const status =
        fields.계약상태 ||
        fields.상태 ||
        raw.match(
          /(?:^|\s)(정상|유효|유지|해지|만기|실효|종료|보장 중)(?=\s|$)/,
        )?.[1] ||
        "미확인";
      const ref = (fields.증권번호 || fields.계약번호 || "").match(
        /[A-Za-z0-9]{4}$/,
      )?.[0];
      const pay =
        fields.납입상태 ||
        raw.match(
          /(?:^|\s)(납입\s*완료|완납|납입\s*면제|납입기간\s*만료|납입\s*중)(?=\s|$)/,
        )?.[1] ||
        "";
      const payment = /납입\s*완료|완납/.test(pay)
        ? "납입 완료"
        : /납입\s*면제/.test(pay)
          ? "납입면제"
          : /납입기간\s*만료/.test(pay)
            ? "납입기간 만료"
            : /납입\s*중/.test(pay)
              ? "납입 중"
              : "확인 필요";
      const premium =
        fields.월보험료 ||
        fields.월납보험료 ||
        (fields.납입주기 === "월납" ? fields.보험료 : "") ||
        "";
      cards.push({
        company,
        product,
        status,
        period,
        page,
        verified: false,
        payment,
        payTerm: [fields.납입주기, fields.납입기간].filter(Boolean).join(" "),
        premium: /^[\d,]+\s*원$/.test(premium)
          ? Number(premium.replace(/\D/g, ""))
          : null,
        ref: ref ? "••••" + ref : undefined,
      });
    }
  });
  const seen = new Set<string>();
  for (const { raw, page, fields: f } of rows) {
    const measured = Object.keys(f).length > 0;
    const dates = raw.match(dateToken) ?? [];
    const period =
      f.보험시기 && f.보험종기
        ? f.보험시기 + " ~ " + f.보험종기
        : dates.length === 2
          ? dates.join(" ~ ")
          : "";
    const key = " " + raw.trim().replace(/\s+/g, " ") + " ";
    let candidates = cards.flatMap((c, i) =>
      (
        measured
          ? compact(f.회사명 || f.보험사 || "") === compact(c.company) &&
            compact(f.상품명 || "") === compact(c.product)
          : key.includes(" " + c.company + " " + c.product + " ")
      )
        ? [i]
        : [],
    );
    if (
      candidates.length > 1 &&
      period &&
      new Set(
        candidates.map((i) =>
          compact(cards[i].company + ":" + cards[i].product),
        ),
      ).size === 1
    )
      candidates = candidates.filter((i) =>
        guide
          ? samePeriod(cards[i].period, period)
          : compact(cards[i].period) === compact(period),
      );
    const contract = candidates.length === 1 ? candidates[0] : -1;
    const face = f.가입금액 || [...raw.matchAll(money)].at(-1)?.[1] || "";
    const pair = contract >= 0 ? cards[contract] : undefined;
    const tail = pair
      ? raw.slice(raw.indexOf(pair.product) + pair.product.length).trim()
      : raw;
    const title =
      f.회사담보명 ||
      tail.split(face || "\t")[0].trim() ||
      f.신정원담보명 ||
      raw;
    const category =
      f.신정원담보명 || (pair ? raw.split(pair.company)[0].trim() : "");
    const name = compact([f.보장유형, f.보장구분, category, title].join(" "));
    const basis =
      /실손형/.test(name) && !/정액형/.test(name)
        ? "실손형"
        : /정액형/.test(name) && !/실손형/.test(name)
          ? "정액형"
          : undefined;
    const kind = basis === "실손형" ? -1 : classify(name);
    const signature = JSON.stringify([
      contract,
      compact(category),
      compact(title),
      compact(face),
      compact(period),
    ]);
    if (contract >= 0 && seen.has(signature)) {
      warn(page, "중복 후보 · 원본 대조");
      continue;
    }
    seen.add(signature);
    if (contract < 0) warn(page, "담보 연결 확인");
    items.push({
      raw,
      cover:
        f.보장상태 === "종료" || f.보장상태 === "유효"
          ? f.보장상태
          : f.보장상태
            ? "확인 필요"
            : undefined,
      page,
      contract,
      category,
      title,
      face,
      basis,
      period,
      kind,
      value:
        kind < 0 ? null : benefit(category + " " + title + " " + face, kind),
      ok: false,
    });
  }
  if (!cards.length || !items.length)
    warnings.push("계약 또는 담보 인식 실패 · 원본 확인");
  return { cards, items, warnings, checked: false };
}

// Only normalize complete valid date pairs. No nearest dates or partial matches.
function samePeriod(a: string, b: string) {
  const key = (s: string) => {
    const pair = compact(s).split(/[~〜–]/);
    if (pair.length !== 2) return;
    const days = pair.map((d) => {
      if (!/^\d{4}[./-]\d{1,2}[./-]\d{1,2}$/.test(d)) return NaN;
      const [y, m, n] = d.split(/[./-]/).map(Number);
      const dt = new Date(Date.UTC(y, m - 1, n));
      return dt.getUTCFullYear() === y &&
        dt.getUTCMonth() === m - 1 &&
        dt.getUTCDate() === n
        ? dt.getTime()
        : NaN;
    });
    if (days[0] <= days[1]) return days.join("/");
  };
  const left = key(a);
  return !!left && left === key(b);
}

// Model output is an unverified transcription. Require source rows, never add it to local totals.
export function reconcile(
  pages: string[][],
  facts: import("../../api/kb/guide").Extraction | null,
) {
  const local = parse(pages, {
    보험상품명: "상품명",
    가입상품명: "상품명",
    보험회사명: "회사명",
  });
  const fallback = { data: local, used: false };
  if (!facts) return fallback;
  const normalized = (s: string) => compact(s).replace(/,/g, "");
  function source(
    page: number,
    cells: string[],
    predicted: string,
  ): { line?: string; product?: string } {
    const lines = pages[page - 1];
    if (!lines) return {};
    const hits = lines.filter((line) => {
      const text = normalized(line);
      return cells.filter(Boolean).every((cell) => {
        const token = normalized(cell);
        if (!/^\d/.test(token)) return text.includes(token);
        const escaped = token
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          .replace(/(원|만|\/|일)/g, "\\s*$1");
        return new RegExp("(^|[^0-9.])" + escaped + "(?![0-9])").test(
          line.replace(/,/g, ""),
        );
      });
    });
    // Product OCR may omit a plan suffix. Prefer the measured PDF column
    // only for a unique row identified independently by the remaining fields.
    const candidates = hits
      .map((line) => {
        const parts = line.split("\t");
        const header = lines
          .slice(0, lines.indexOf(line))
          .reverse()
          .map((l) => l.split("\t").map(compact))
          .find(
            (h) =>
              h.length === parts.length &&
              h.some((v) => /^(보험|가입)?상품명$/.test(v)),
          );
        const index =
          header?.findIndex((v) => /^(보험|가입)?상품명$/.test(v)) ?? -1;
        const actual = index >= 0 ? parts[index].trim() : "";
        const product =
          actual ||
          (predicted && normalized(line).includes(normalized(predicted))
            ? predicted
            : "");
        return { line, product };
      })
      .filter((c) => c.product);
    if (candidates.length === 1) return candidates[0];
    const exact = candidates.filter(
      (c) => compact(c.product) === compact(predicted),
    );
    return exact.length === 1 ? exact[0] : {};
  }
  const cards: Card[] = [],
    items: Item[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  for (const row of facts.contracts) {
    const { page, company, status, monthly, start, end, payment } = row;
    const { line, product } = source(
      page,
      [company, status, monthly, start, end, payment],
      row.product,
    );
    if (!company || !product || !line || seen.has(page + ":" + line))
      return fallback;
    seen.add(page + ":" + line);
    const original = local.cards.filter(
      (c) =>
        c.page === page &&
        compact(c.company) === compact(company) &&
        compact(c.product) === compact(product) &&
        samePeriod(c.period, start + " ~ " + end),
    );
    const old = original.length === 1 ? original[0] : undefined;
    cards.push({
      company,
      product,
      page,
      verified: false,
      status: status || "미확인",
      period: start && end ? start + " ~ " + end : "",
      payment: old?.payment ?? "확인 필요",
      ref: old?.ref,
      payTerm: old?.payTerm,
      premium:
        old?.premium ??
        (/미납|가족|대납/.test(line) ||
        !/^\d+원$/.test(normalized(monthly)) ||
        !pages[page - 1].some((s) => /월납?보험료/.test(compact(s)))
          ? null
          : Number(normalized(monthly).slice(0, -1))),
    });
  }
  for (const row of facts.details) {
    const {
      page,
      company,
      title,
      category,
      start,
      end,
      amount: face,
      basis,
      status,
    } = row;
    const { line, product } = source(
      page,
      [company, title, category, start, end, face, status],
      row.product,
    );
    if (
      !line ||
      !product ||
      (!title && !category) ||
      seen.has(page + ":" + line)
    )
      return fallback;
    seen.add(page + ":" + line);
    const period = start && end ? start + " ~ " + end : "";
    let candidates = cards.flatMap((c, i) =>
      compact(c.company) === compact(company) &&
      compact(c.product) === compact(product)
        ? [i]
        : [],
    );
    if (candidates.length > 1)
      candidates = candidates.filter((i) =>
        samePeriod(cards[i].period, period),
      );
    const contract = candidates.length === 1 ? candidates[0] : -1;
    if (contract < 0) warnings.push(page + "쪽 담보 연결 확인");
    const fields = line.split("\t");
    const header = pages[page - 1]
      .slice(0, pages[page - 1].indexOf(line))
      .reverse()
      .map((l) => l.split("\t").map(compact))
      .find((h) => h.length === fields.length && h.includes("회사담보명"));
    const from = (k: string) => fields[header?.indexOf(k) ?? -1]?.trim();
    const originalCategory = from("신정원담보명") || category;
    const originalTitle = from("회사담보명") || title;
    const originalFace = from("가입금액") || face;
    if (face && normalized(originalFace) !== normalized(face)) return fallback;
    const explicitBasis =
      basis && compact(line).includes(basis) ? basis : undefined;
    const name = originalCategory + " " + originalTitle;
    const kind =
      explicitBasis === "실손형" || /실손형/.test(name)
        ? -1
        : classify(compact(name));
    items.push({
      page,
      contract,
      raw: line,
      category: originalCategory,
      title: originalTitle,
      period,
      face: originalFace,
      basis:
        explicitBasis === "정액형" || explicitBasis === "실손형"
          ? explicitBasis
          : undefined,
      cover:
        status === "유효" || status === "종료"
          ? status
          : status || !!start !== !!end
            ? "확인 필요"
            : undefined,
      kind,
      value: kind < 0 ? null : benefit(name + " " + originalFace, kind),
      ok: false,
    });
  }
  if (
    cards.length < local.cards.length ||
    items.length < local.items.length ||
    items.filter((x) => x.contract >= 0).length <
      local.items.filter((x) => x.contract >= 0).length
  )
    return fallback;
  return { data: { cards, items, warnings, checked: false }, used: true };
}
