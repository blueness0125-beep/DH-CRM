"use client";
import { useRef, useState } from "react";
import type { Card, Item } from "./model";
export function Policy({
  card: c,
  items,
  state,
  display,
}: {
  card: Card;
  items: Item[];
  state: string;
  display: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const groups = ["정액형", "실손형", "유형 미확인"];
  const first =
    groups.find((g) => items.some((x) => (x.basis ?? groups[2]) === g)) ??
    groups[2];
  const [tab, change] = useState(first);
  const summary = (
    <span className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_32%]">
      <span>
        <span className="inline-block rounded bg-teal-50 px-2 py-0.5 text-xs font-bold text-teal-800">
          {c.company}
        </span>{" "}
        <small>{c.ref}</small>
        <strong className="my-1 block break-keep text-base [overflow-wrap:anywhere]">
          {c.product}
        </strong>
        <span className="flex flex-wrap gap-2 text-xs text-slate-600">
          <b className="text-teal-800">
            {state} · {c.payment ?? "납입 미확인"}
          </b>
          {c.period || "기간 미확인"} <span>원본 {c.page}쪽</span>
        </span>
      </span>
      <span className="flex flex-wrap items-center justify-between gap-2 sm:border-l sm:pl-4">
        <small>{c.payTerm || "납입 조건 미표시"}</small>
        <strong className="text-base">{display}</strong>
        {c.history && <small>{c.history}</small>}
      </span>
    </span>
  );
  const visible = items.filter((x) => (x.basis ?? groups[2]) === tab);
  return (
    <article>
      <button
        type="button"
        aria-haspopup="dialog"
        className="w-full rounded-xl! border bg-white! px-4! py-3! text-left text-slate-900! shadow-sm hover:border-teal-600"
        onClick={() => {
          change(first);
          dialog.current?.showModal();
        }}
      >
        {summary}
        <span className="mt-1 block text-right text-xs font-semibold text-teal-800">
          보장상세내역 {items.length ? items.length + "건" : "확인 필요"} ›
        </span>
      </button>
      <dialog
        ref={dialog}
        aria-label="보장상세내역"
        className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,800px)] max-w-none rounded-xl bg-white text-sm text-slate-900 shadow-xl backdrop:bg-slate-950/50"
      >
        <div className="flex max-h-[90dvh] flex-col">
          <header className="flex items-center justify-between bg-slate-800 px-5 py-2 font-bold text-white">
            보장상세내역
            <button
              type="button"
              aria-label="닫기"
              className="bg-transparent! text-xl"
              onClick={() => dialog.current?.close()}
            >
              ×
            </button>
          </header>
          <div className="overflow-auto">
            <div className="p-4">{summary}</div>
            <div className="sticky top-0 flex bg-white">
              {groups.map((g) => (
                <button
                  type="button"
                  key={g}
                  aria-pressed={tab === g}
                  className={
                    "flex-1 rounded-none! border-b-2 px-1! text-xs sm:text-sm " +
                    (tab === g
                      ? "border-teal-800 bg-teal-50! font-bold text-teal-900!"
                      : "bg-white! text-slate-600!")
                  }
                  onClick={() => change(g)}
                >
                  {g} {g !== groups[2] ? "보장" : ""} (
                  {items.filter((x) => (x.basis ?? groups[2]) === g).length})
                </button>
              ))}
            </div>
            <table className="w-full table-fixed text-left text-xs [overflow-wrap:anywhere] sm:text-sm [&_td]:p-2 [&_th]:p-2">
              <thead className="bg-slate-100">
                <tr>
                  <th className="w-[21%]">보장구분</th>
                  <th>보장명</th>
                  <th className="w-[23%] text-right">보장금액</th>
                  <th className="w-[19%]">보장상태</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((x, i) => (
                  <tr key={i} className="border-b">
                    <td>{x.category || "미표시"}</td>
                    <td>
                      {x.title || x.raw}
                      <small className="block text-slate-500">
                        {x.period} · 원본 {x.page}쪽
                      </small>
                    </td>
                    <td className="text-right font-semibold tabular-nums">
                      {x.face ||
                        (x.value
                          ? x.value.toLocaleString("ko-KR") +
                            "만원" +
                            (x.kind >= 6 ? "/일" : "")
                          : "미표시")}
                    </td>
                    <td>{x.cover || "미확인"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visible.length && (
              <p className="p-5">
                이 유형으로 연결된 내역이 없습니다. 원본을 확인하세요.
              </p>
            )}
          </div>
        </div>
      </dialog>
    </article>
  );
}
