"use client";
import "@fontsource/noto-sans-kr/400.css";
import { useState, useEffect } from "react";
import { Policy } from "./policy";
import { summary, labels, type Body } from "./model";
import { download, read } from "./files";
type Rules = { version: number; rules: number[][] };
type View = {
  name: string;
  canManageRules: boolean;
  current: Rules;
  d: null | {
    revision: number;
    stage: string;
    report: Body & Rules & { note?: string };
  };
};
async function call(
  id: string,
  action: string,
  data = {},
  file?: File,
  renewal?: string,
) {
  const metadata = JSON.stringify({ id, action, ...data, renewal });
  const form = new FormData();
  if (file) {
    form.append("metadata", metadata);
    form.append("pdf", file, "original.pdf");
  }
  const res = await fetch("/api/kb", {
    method: "POST",
    headers: file ? undefined : { "Content-Type": "application/json" },
    body: file ? form : metadata,
  });
  if (!res.ok)
    throw Error(
      (
        {
          413: "원본 3MB 또는 분석 데이터 800KB 한도를 초과했습니다.",
          415: "정상적인 PDF 파일을 선택하세요.",
          409: "다른 변경이 있습니다. 새로고침하세요.",
          422: "계약·담보 연결과 확인 체크를 완료하세요.",
          403: renewal
            ? "갱신 대상과 접근 권한을 확인하세요. 자동차보험은 별도로 저장할 수 있습니다."
            : "접근 권한 또는 서버 설정을 확인하세요.",
        } as Record<number, string>
      )[res.status] ?? "자료와 입력값을 확인하세요.",
    );
  return res;
}
export default function Review({
  id,
  settings = false,
  readOnly = false,
  renewal,
}: {
  id: string;
  settings?: boolean;
  readOnly?: boolean;
  renewal?: string;
}) {
  const [v, set] = useState<View>(),
    [b, update] = useState<Body>(),
    [file, select] = useState<File>(),
    [msg, tell] = useState("불러오는 중…"),
    [busy, lock] = useState(false),
    [note, write] = useState("");
  useEffect(() => {
    let active = true;
    call(id, "load", {}, undefined, renewal)
      .then((r) => r.json())
      .then((data: View) => {
        if (!active) return;
        set(data);
        update(data.d?.report);
        tell("");
      })
      .catch((e) => {
        if (active) tell(e.message);
      });
    return () => {
      active = false;
    };
  }, [id, renewal]);
  async function run(fn: () => Promise<void>) {
    lock(true);
    tell("");
    try {
      await fn();
    } catch (e) {
      tell(e instanceof Error ? e.message : "처리 실패");
    } finally {
      lock(false);
    }
  }
  const base = "/admin/kb/" + id;
  const back = !renewal && (
    <a href={settings ? base : "/admin/customers/" + id}>
      ← {settings ? "보장분석" : "기존 고객 화면"}
    </a>
  );
  if (!v)
    return (
      <>
        {back} {msg}
      </>
    );
  const { canManageRules, d, current, name } = v;
  const stage = d?.stage ?? "정리 중";
  if (readOnly && !d)
    return (
      <p className="text-sm text-slate-600">저장된 KB 보장분석이 없습니다.</p>
    );
  const editable = !readOnly && ["정리 중", "수정 요청"].includes(stage);
  const { rules, version } = settings || editable || !d ? current : d.report;
  const s = b && summary(editable ? { ...b, asOf: undefined } : b, rules);
  function save(action: string) {
    return run(async () => {
      await call(
        id,
        action,
        {
          body: b,
          revision: d?.revision ?? 0,
          version,
          rules,
          note,
        },
        file,
        renewal,
      );
      const next: View = await (
        await call(id, "load", {}, undefined, renewal)
      ).json();
      set(next);
      update(next.d?.report);
      select(undefined);
      write("");
      tell("저장했습니다.");
    });
  }
  return (
    <fieldset
      disabled={busy}
      className="mx-auto max-w-5xl space-y-3 text-sm [&_button]:rounded-lg [&_button]:bg-teal-800 [&_button]:px-4 [&_button]:py-2 [&_button]:text-white [&_input]:min-w-0 [&_input]:rounded [&_input]:border [&_input]:p-2 [&_a]:text-teal-700"
    >
      {!renewal && (
        <nav className="flex justify-between">
          {back}
          {!settings && (
            <a href={base + "/settings"} target="_blank">
              사무실 기준 v{current.version} ↗
            </a>
          )}
        </nav>
      )}
      <p role="alert" className="sticky top-0 bg-amber-50 text-amber-900">
        {busy ? "처리 중…" : msg}
      </p>
      {settings ? (
        <>
          <h1 className="text-xl font-bold">
            사무실 공통 기준 · v{version} (만원)
          </h1>
          {rules.map((row, i) => (
            <div key={i} className="grid grid-cols-3 gap-2">
              {labels[i]}
              {i > 5 ? " 1~180일 / 일" : ""}
              {row.map((n, j) => (
                <input
                  key={j}
                  type="number"
                  disabled={!canManageRules}
                  value={n || ""}
                  onChange={(e) => {
                    row[j] = +e.target.value;
                    set({ ...v });
                  }}
                />
              ))}
            </div>
          ))}
          {canManageRules && (
            <button onClick={() => save("rules")}>관리자 · 새 버전 저장</button>
          )}
        </>
      ) : (
        <>
          <header className="flex flex-wrap items-center gap-4">
            <h1 className="mr-auto text-2xl font-bold">
              {name}{" "}
              <small className="text-sm text-teal-700">
                {stage} · v{version}
              </small>
            </h1>
            {d && (
              <button
                onClick={() =>
                  run(async () => {
                    const url = URL.createObjectURL(
                      await (
                        await call(id, "source", {}, undefined, renewal)
                      ).blob(),
                    );
                    const a = document.createElement("a");
                    a.target = "_blank";
                    a.rel = "noopener";
                    a.href = url;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 120000);
                  })
                }
              >
                원본 PDF 열기
              </button>
            )}
            {d &&
              b &&
              ["검토 요청", "그대로 유지", "제안서 생성"].includes(stage) && (
                <button
                  onClick={() =>
                    run(() => download(name, b, rules, version, stage))
                  }
                >
                  제안서 PDF 다운로드
                </button>
              )}
          </header>
          {editable && !d && (
            <label>
              KB 보장분석 PDF · 3MB 이하 필수{" "}
              <span className="block my-1 text-sm text-slate-700">
                파일 선택 즉시 개인정보가 포함될 수 있는 PDF 원본 전체를 외부
                서비스 Google Gemini로 전송해 분석합니다. 저장은 별도로
                진행합니다.
              </span>
              <input
                type="file"
                accept="application/pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f)
                    run(async () => {
                      update(undefined);
                      select(undefined);
                      const { data, used, received } = await read(
                        f,
                        async () => {
                          try {
                            return (
                              (
                                await (
                                  await call(id, "analyze", {}, f, renewal)
                                ).json()
                              ).facts ?? null
                            );
                          } catch {
                            return null;
                          }
                        },
                      );
                      tell(
                        used
                          ? "Gemini 원본 분석 완료 · 저장 전 계약과 담보를 대조하세요."
                          : received
                            ? "Gemini 결과와 원문 대조 불일치 · 기본 분석을 표시합니다."
                            : "Gemini 분석 실패 · 기본 분석을 표시합니다. 원본과 대조하세요.",
                      );
                      update(data);
                      select(f);
                    });
                }}
              />
            </label>
          )}
          {d?.report.note && <p>검토 의견 · {d.report.note}</p>}
          {b && s && (
            <>
              <section className="space-y-2">
                <div className="flex flex-wrap items-baseline gap-3">
                  <h2 className="text-lg font-bold">
                    {s.count
                      ? "현재 보장 중 " + s.count + "건"
                      : !b.cards.length
                        ? "계약 목록 인식 실패 · 보장 여부 미확인"
                        : "현재 보장 여부 확인 필요"}
                  </h2>
                  <span className="text-slate-500">
                    확인된 개인 월납 {s.total}
                  </span>
                  <small className="ml-auto">{s.day} 기준</small>
                </div>
                {(!b.items.length ||
                  b.items.some((x) => !b.cards[x.contract])) && (
                  <p
                    role="alert"
                    className="rounded bg-amber-50 p-3 text-amber-900"
                  >
                    {b.items.length
                      ? "계약 미연결 담보 " +
                        b.items.filter((x) => !b.cards[x.contract]).length +
                        "건"
                      : "담보 인식 실패"}{" "}
                    · 미가입을 의미하지 않습니다. 원본을 대조하세요.
                  </p>
                )}
                {[
                  ...s.live,
                  ...s.other.filter(
                    (c) => !c.verified || c.state === "확인 필요",
                  ),
                ].map((c) => (
                  <Policy
                    key={c.index}
                    card={c}
                    state={
                      c.active
                        ? "보장 중" +
                          (c.status === "일부 특약" ? " (일부 특약)" : "")
                        : c.status + " · " + c.state
                    }
                    display={c.display}
                    items={b.items.filter((x) => x.contract === c.index)}
                  />
                ))}
              </section>
              <section className="overflow-x-auto rounded-xl border bg-card p-4">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                  <h2 className="text-lg font-bold">보장별 기준 대비</h2>
                  <b className="text-rose-700">기준 미달 {s.short}</b>
                  <b className="text-amber-700">확인 필요 {s.pending}</b>
                  <small className="ml-auto text-slate-500">
                    범위 기준은 하한까지의 부족액 · 미확인은 미가입을 뜻하지
                    않습니다
                  </small>
                </div>
                <table className="w-full min-w-[640px] text-right tabular-nums">
                  <thead className="bg-slate-50 text-xs text-slate-600">
                    <tr>
                      {[
                        "보장 항목",
                        "현재 확인액",
                        "사무실 기준",
                        "부족 금액",
                        "판정",
                      ].map((t) => (
                        <th key={t} className="p-2 first:text-left">
                          {t}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {s.rows.map(([label, target, amount, state, gap, why]) => (
                      <tr key={label} className="border-t">
                        <td className="p-2 text-left">
                          <details>
                            <summary className="cursor-pointer font-medium">
                              {label}
                            </summary>
                            <small>{why}</small>
                          </details>
                        </td>
                        <td>{amount}</td>
                        <td>{target}</td>
                        <td className="font-bold text-rose-700">{gap}</td>
                        <td className="p-2">
                          <b
                            className={
                              "rounded px-2 py-1 text-xs " +
                              (state === "기준 미달"
                                ? "bg-rose-50 text-rose-700"
                                : state === "확인 필요"
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-teal-50 text-teal-800")
                            }
                          >
                            {state}
                          </b>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
              {(editable || s.other.length > 0) && (
                <details open={editable}>
                  <summary>
                    계약 확인 · 현재 목록 제외 {s.other.length}건
                  </summary>
                  <div>
                    {b.cards.map(
                      (c, i) =>
                        (editable || s.other.some((x) => x.index === i)) && (
                          <article key={i} className="border-b py-2">
                            {c.company} {c.product} · {c.status} · {c.period} ·
                            원본 {c.page}쪽 ·{" "}
                            {s.other.find((x) => x.index === i)?.state ??
                              "보장 중"}
                            {editable && (
                              <details>
                                <summary>계약 확인 / 수정</summary>

                                <label>
                                  납입 상태{" "}
                                  <select
                                    value={c.payment ?? "확인 필요"}
                                    onChange={(e) => {
                                      c.payment = e.target
                                        .value as typeof c.payment;
                                      c.verified = false;
                                      update({ ...b });
                                    }}
                                  >
                                    {[
                                      "확인 필요",
                                      "납입 중",
                                      "납입 완료",
                                      "납입기간 만료",
                                      "납입면제",
                                    ].map((t) => (
                                      <option key={t}>{t}</option>
                                    ))}
                                  </select>
                                </label>
                                {(
                                  [
                                    "company",
                                    "product",
                                    "status",
                                    "period",
                                    "premium",
                                    "page",
                                    "payTerm",
                                    "history",
                                  ] as const
                                ).map((key, j) => (
                                  <label className="block" key={key}>
                                    {
                                      [
                                        "보험사",
                                        "상품",
                                        "보장 상태 (유효/일부 특약/종료/해지/실효/미확인)",
                                        "보장 기간 (YYYY.MM.DD ~ YYYY.MM.DD)",
                                        "개인 월납 원",
                                        "근거 쪽",
                                        "납입 주기 · 기간",
                                        "확인된 횟수 · 납입률 · 누적액",
                                      ][j]
                                    }
                                    <input
                                      className="w-full"
                                      value={c[key] ?? ""}
                                      onChange={(e) => {
                                        const t = e.target.value;
                                        if (key === "premium")
                                          c.premium = t === "" ? null : +t;
                                        else if (key === "page") c.page = +t;
                                        else c[key] = t;
                                        c.verified = false;
                                        update({ ...b });
                                      }}
                                    />
                                  </label>
                                ))}
                                <label>
                                  <input
                                    type="checkbox"
                                    checked={c.verified}
                                    onChange={() => {
                                      c.verified = !c.verified;
                                      update({ ...b });
                                    }}
                                  />{" "}
                                  개인 월납·상태 확인 (가족 부담은 빈칸)
                                </label>
                                <button
                                  onClick={() => {
                                    b.cards.splice(i, 1);
                                    for (const x of b.items)
                                      if (x.contract >= i) {
                                        x.contract = -1;
                                        x.ok = false;
                                      }
                                    update({ ...b });
                                  }}
                                >
                                  행 제외
                                </button>
                              </details>
                            )}
                          </article>
                        ),
                    )}
                  </div>
                </details>
              )}{" "}
              {editable && (
                <button
                  onClick={() =>
                    update({
                      ...b,
                      cards: [
                        ...b.cards,
                        {
                          company: "",
                          product: "",
                          period: "",
                          premium: null,
                          status: "미확인",
                          page: 1,
                          verified: false,
                          payment: "확인 필요",
                        },
                      ],
                    })
                  }
                >
                  + 계약 추가
                </button>
              )}
              {!readOnly && (
                <details>
                  <summary>
                    원문 대조 · 담보 {b.items.length}건 / 서식 확인{" "}
                    {b.warnings.length}건
                  </summary>
                  {b.warnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                  <p>
                    같은 범위·지급 단위·동시 지급이 확인된 금액만 인정하세요.
                    간병은 1~180일, 요양병원·통합서비스 별도. 제외 항목도
                    확인하세요.
                  </p>
                  <fieldset disabled={!editable}>
                    {b.items.map((x, i) => (
                      <div
                        key={i}
                        className="my-3 flex flex-wrap gap-2 border-b pb-2"
                        onChange={(e) => {
                          if (
                            (e.target as HTMLInputElement).type !== "checkbox"
                          )
                            x.ok = false;
                          update({ ...b });
                        }}
                      >
                        <input
                          className="w-full"
                          value={x.raw}
                          readOnly={!x.raw.startsWith("수동")}
                          onChange={(e) => (x.raw = e.target.value)}
                        />
                        <input
                          className="w-14"
                          value={x.page}
                          onChange={(e) => (x.page = +e.target.value)}
                        />
                        쪽
                        <input
                          placeholder="특약 기간 (계약과 다를 때)"
                          value={x.period ?? ""}
                          onChange={(e) => (x.period = e.target.value)}
                        />
                        <select
                          value={x.cover ?? ""}
                          onChange={(e) =>
                            (x.cover = e.target.value as typeof x.cover)
                          }
                        >
                          <option value="" disabled>
                            계약 기간 적용
                          </option>
                          {["유효", "종료", "확인 필요"].map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </select>
                        <select
                          value={x.contract}
                          onChange={(e) => (x.contract = +e.target.value)}
                        >
                          <option value={-1}>계약 미연결</option>
                          {b.cards.map((c, j) => (
                            <option key={j} value={j}>
                              {j + 1}. {c.company} {c.product}
                            </option>
                          ))}
                        </select>
                        <select
                          value={x.kind}
                          onChange={(e) => (x.kind = +e.target.value)}
                        >
                          <option value={-1}>별도 / 제외</option>
                          {labels.map((l, j) => (
                            <option key={j} value={j}>
                              {l}
                            </option>
                          ))}
                        </select>
                        <input
                          className="w-24"
                          value={x.value ?? ""}
                          onChange={(e) => (x.value = +e.target.value || null)}
                        />
                        만원
                        <label>
                          <input
                            type="checkbox"
                            checked={x.ok}
                            onChange={() => (x.ok = !x.ok)}
                          />{" "}
                          확인
                        </label>
                      </div>
                    ))}
                    <button
                      onClick={() =>
                        update({
                          ...b,
                          items: [
                            ...b.items,
                            {
                              raw: "수동 · ",
                              value: null,
                              contract: -1,
                              kind: -1,
                              page: 1,
                              ok: false,
                            },
                          ],
                        })
                      }
                    >
                      + 담보 추가
                    </button>
                  </fieldset>
                </details>
              )}
              {editable && (
                <div className="flex flex-wrap gap-3">
                  <label>
                    <input
                      type="checkbox"
                      checked={b.checked}
                      onChange={() => update({ ...b, checked: !b.checked })}
                    />{" "}
                    원본·누락·중복·지급 단위 대조 완료
                  </label>
                  <button onClick={() => save("정리 중")}>임시 저장</button>
                  <button onClick={() => save("검토 요청")}>검토 요청</button>
                </div>
              )}
              {!readOnly && stage === "검토 요청" && (
                <div className="flex flex-wrap gap-2">
                  <input
                    placeholder="검토 의견"
                    value={note}
                    onChange={(e) => write(e.target.value)}
                  />
                  {["수정 요청", "그대로 유지", "제안서 생성"].map((t) => (
                    <button key={t} onClick={() => save(t)}>
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </fieldset>
  );
}
