import { parse, summary, type Body } from "./model";
type Token = { x: number; s: string; width: number };
function columns(lines: Token[][]) {
  let cuts: number[] = [];
  return lines.map((line) => {
    const tokens = line.filter((t) => t.s).sort((a, b) => a.x - b.x);
    const raw = tokens.map((t) => t.s).join(" ");
    if (
      /상품명/.test(raw) &&
      /회사명|보험사|보험회사/.test(raw) &&
      tokens.length >= 3 &&
      tokens.some((t) => /^(가입|보험)?상품명$/.test(t.s))
    ) {
      cuts = tokens
        .slice(1)
        .map((t, i) => (tokens[i].x + tokens[i].width + t.x) / 2);
      return tokens.map((t) => t.s).join("\t");
    }
    if (!cuts.length || tokens.length < 2) return raw;
    const row = Array.from({ length: cuts.length + 1 }, () => [] as string[]);
    for (const t of tokens)
      row[cuts.filter((x) => x < t.x + t.width / 2).length].push(t.s);
    return row.map((c) => c.join(" ")).join("\t");
  });
}
export async function read(
  file: File,
  assist?: () => Promise<Record<string, string> | null>,
) {
  if (file.size > 3000000) throw Error("3MB 이하 PDF를 선택하세요");
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const task = pdf.getDocument({
    data: await file.arrayBuffer(),
  });
  try {
    const doc = await task.promise;
    const pages: string[][] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const p = await doc.getPage(n);
      const lines = new Map<number, Token[]>();
      for (const t of (await p.getTextContent()).items)
        if ("str" in t) {
          if (!t.str.trim()) continue;
          const y =
            [...lines.keys()].find(
              (v) => Math.abs(v - t.transform[5]) <= 2.5,
            ) ?? t.transform[5];
          lines.set(y, [
            ...(lines.get(y) ?? []),
            { x: t.transform[4], s: t.str.trim(), width: t.width },
          ]);
        }
      const ordered = [...lines.entries()]
        .sort(([a], [b]) => b - a)
        .map(([, l]) => l);
      const table = ordered
        .slice(0, 12)
        .flat()
        .map((t) => t.s)
        .join("")
        .replace(/\s/g, "");
      pages.push(
        /전체계약리스트|상품별가입담보상세|신정원담보명/.test(table)
          ? columns(ordered)
          : ordered.map((l) =>
              l
                .sort((a, b) => a.x - b.x)
                .map((t) => t.s)
                .filter(Boolean)
                .join(" "),
            ),
      );
    }
    const first = parse(pages);
    if (
      assist &&
      (!first.cards.length ||
        !first.items.length ||
        first.items.some((x) => x.contract < 0) ||
        first.warnings.length ||
        pages.some((page) =>
          page.some((line) => /가입상품명|보험상품명|보험회사명/.test(line)),
        ))
    ) {
      const guide = await assist();
      if (guide) {
        const next = parse(pages, guide);
        const linked = (b: Body) =>
          b.items.filter((x) => x.contract >= 0).length;
        if (
          next.cards.length >= first.cards.length &&
          next.items.length >= first.items.length &&
          linked(next) >= linked(first)
        )
          return next;
      }
    }
    return first;
  } finally {
    await task.destroy();
  }
}
export async function download(
  name: string,
  b: Body,
  r: number[][],
  version: number,
  stage: string,
) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ compress: true, putOnlyUsedFonts: true });
  const url = new URL(
    "@expo-google-fonts/nanum-gothic/400Regular/NanumGothic_400Regular.ttf",
    import.meta.url,
  );
  const response = await fetch(url);
  if (!response.ok) throw Error("한글 글꼴을 불러오지 못했습니다.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  pdf.addFileToVFS("NanumGothic.ttf", btoa(binary));
  pdf.addFont("NanumGothic.ttf", "KBRPTA+NanumGothic", "normal");
  pdf.setFont("KBRPTA+NanumGothic", "normal");
  const s = summary(b, r);
  const ink = "#162D3A",
    muted = "#425866",
    accent = "#00675F",
    alert = "#9E293A";
  const left = 16,
    right = 194;
  let y = 18;
  function text(
    t: string,
    x: number,
    at: number,
    size = 10,
    color = ink,
    align: "left" | "right" = "left",
    max = 178,
  ) {
    pdf.setFontSize(size);
    const w = pdf.getTextWidth(t);
    if (w > max) pdf.setFontSize((size * max) / w);
    pdf.setTextColor(color).text(t, x, at, { align });
  }
  function rule(at: number) {
    pdf.setDrawColor("#CCD8D9").setLineWidth(0.22).line(left, at, right, at);
  }
  function wrap(t: string, size: number) {
    pdf.setFontSize(size);
    const result: string[] = [];
    let row = "";
    for (const word of t.trim().split(/\s+/)) {
      const candidate = row ? row + " " + word : word;
      if (pdf.getTextWidth(candidate) <= 176) {
        row = candidate;
        continue;
      }
      if (row) result.push(row);
      row = "";
      for (const ch of word) {
        if (pdf.getTextWidth(row + ch) > 176) {
          result.push(row);
          row = "";
        }
        row += ch;
      }
    }
    if (row) result.push(row);
    return result;
  }
  function room(h: number) {
    if (y + h <= 278) return;
    pdf.addPage();
    text("건강보장 점검 제안서   /   " + name, 16, 15, 10, accent, "left", 130);
    text(s.day, right, 15, 9, muted, "right");
    rule(19);
    y = 28;
  }
  function section(title: string, color = ink) {
    room(20);
    text(title, left, y, 13, color);
    y += 7;
  }
  text("건강보장 점검 제안서", left, y + 4, 20);
  text(
    stage === "검토 요청"
      ? "검토용 초안"
      : stage === "그대로 유지"
        ? "기존 계약 유지"
        : "상담 자료",
    right,
    y + 3,
    10,
    accent,
    "right",
  );
  y += 14;
  text(name + " 고객님", left, y, 12, ink, "left", 90);
  text(
    "기준일  " + s.day + "     /     제안 기준 v" + version,
    right,
    y,
    9,
    muted,
    "right",
  );
  y += 5;
  pdf.setFillColor("#EAF3F2").rect(left, y, 178, 12, "F");
  text(
    "현재 보장 중 " + s.count + "건     ·     확인된 개인 월납 " + s.total,
    20,
    y + 7.7,
    10,
    accent,
  );
  text(
    "기준 미달 " + s.short + "건     /     확인 필요 " + s.pending + "건",
    190,
    y + 7.7,
    10,
    ink,
    "right",
  );
  y += 24;
  const groups = [
    {
      title: "먼저 확인할 보완 항목",
      color: alert,
      rows: s.rows.filter((x) => x[3] === "기준 미달"),
    },
    {
      title: "추가 확인이 필요한 보장",
      color: ink,
      rows: s.rows.filter((x) => x[3] === "확인 필요"),
    },
    {
      title: "기준을 충족한 보장",
      color: accent,
      rows: s.rows.filter((x) => ["충족", "기준 상회"].includes(x[3])),
    },
  ];
  for (const [index, g] of groups.entries()) {
    if (!g.rows.length && index !== 0) continue;
    room(17 + g.rows.length * 8);
    section(g.title + "   " + g.rows.length + "건", g.color);
    if (!g.rows.length) {
      text("확인된 자료에서 기준 미달로 판정된 항목이 없습니다.", left, y);
      y += 11;
      continue;
    }
    const columns = [18, 105, 150, 192];
    const cells = (a: string[], header = false) =>
      a.forEach((v, i) =>
        text(
          v,
          columns[i],
          y,
          header ? 8.5 : 10,
          header ? muted : i === 3 ? g.color : ink,
          i ? "right" : "left",
          [55, 30, 42, 39][i],
        ),
      );
    cells(
      ["항목", "현재 확인액", "제안 기준", ["부족액", "판정", "판정"][index]],
      true,
    );
    rule(y + 2);
    y += 8;
    for (const [label, target, amount, state, gap] of g.rows) {
      cells([label, amount, target, index === 0 ? gap : state]);
      rule(y + 2.5);
      y += 8;
    }
    y += 4;
  }
  room(27);
  section("현재 보장 중인 계약   " + s.count + "건");
  for (const c of s.live) {
    const product = wrap(c.company + "   /   " + c.product, 10);
    const detail = wrap(
      [
        c.status,
        c.payment ?? "납입 미확인",
        c.period,
        c.display,
        "원본 " + c.page + "쪽",
      ].join("   ·   "),
      9,
    );
    room(Math.min(240, 6 * (product.length + detail.length) + 2));
    for (const t of product) {
      room(6);
      text(t, left, y);
      y += 6;
    }
    for (const t of detail) {
      room(6);
      text(t, left, y, 9, muted);
      y += 6;
    }
    y += 2;
  }
  room(24);
  y += 2;
  rule(y);
  y += 6;
  text("상담 참고", left, y, 9, accent);
  y += 5;
  text(
    "범위 기준은 하한까지의 차액입니다. 간병은 상해와 질병 각각 1~180일 기준입니다.",
    left,
    y,
    9,
    muted,
  );
  y += 5;
  text(
    "미확인은 미가입을 뜻하지 않습니다. 기존 계약 유지도 고려해 원본과 약관을 함께 확인하세요.",
    left,
    y,
    9,
    muted,
  );
  const pages = pdf.getNumberOfPages();
  for (let n = 1; n <= pages; n++) {
    pdf.setPage(n);
    text("건강보장 점검   /   상담용", left, 287, 8, muted);
    text(n + "  /  " + pages, right, 287, 8, muted, "right");
  }
  pdf.save("보장제안서.pdf");
}
