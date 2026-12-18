import { parse, summary, type Body } from "./model";
export async function read(file: File) {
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
      const lines = new Map<number, { x: number; s: string }[]>();
      for (const t of (await p.getTextContent()).items)
        if ("str" in t) {
          const y = Math.round(t.transform[5] / 3);
          lines.set(y, [
            ...(lines.get(y) ?? []),
            { x: t.transform[4], s: t.str.trim() },
          ]);
        }
      pages.push(
        [...lines.entries()]
          .sort(([a], [b]) => b - a)
          .map(([, l]) =>
            l
              .sort((a, b) => a.x - b.x)
              .map((t) => t.s)
              .filter(Boolean)
              .join(" "),
          ),
      );
    }
    return parse(pages);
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
  const pdf = new jsPDF();
  const s = summary(b, r);
  const lines = [
    "건강보장 점검 제안서",
    name + "   |   " + stage + "   |   사무실 상담 기준 v" + version,
    "현재 보장 중 " + s.count + "건     확인된 개인 월납 소계 " + s.total,
    "보장 항목    /    기준    /    확인 금액    /    판정    /    부족액(하한)    /    근거",
    ...s.rows.map((row) => row.join("    /    ")),
    "간병 기준은 상해·질병 각각 1~180일입니다.",
    "기준 미달 항목은 기존 보장 유지와 보강을 함께 검토하세요.",
    "미확인 항목은 원본과 약관 확인 전 판단을 보류합니다.",
    "계약별 현황",
    "보장 기준일 " + s.day,
    ...s.live.map((c) =>
      [
        c.company,
        c.product,
        c.status + " · " + (c.payment ?? "납입 미확인"),
        c.period,
        c.display,
        c.page + "쪽",
      ].join(" · "),
    ),
  ];
  const canvas = document.createElement("canvas");
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext("2d")!;
  const font = '36px "Noto Sans KR"';
  const loaded = await document.fonts.load(font, lines.join(""));
  if (!loaded.length) throw Error("한글 글꼴 로딩 실패");
  let y = 0;
  function flush() {
    pdf.addImage(canvas.toDataURL(), "PNG", 0, 0, 210, 297);
  }
  for (const line of lines) {
    let part = "";
    for (const ch of line + "\n") {
      if (!y) {
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 1240, 1754);
        ctx.font = font;
        y = 100;
      }
      if (ch === "\n" || ctx.measureText(part + ch).width > 1080) {
        ctx.fillStyle = y === 100 ? "#04766c" : "#172b45";
        ctx.fillText(part, 75, y);
        part = "";
        y += 68;
        if (y > 1670) {
          flush();
          pdf.addPage();
          y = 0;
        }
      }
      if (ch !== "\n") part += ch;
    }
  }
  flush();
  pdf.save("보장제안서.pdf");
}
