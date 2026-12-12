"use client";

import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import {
  KNOPKI_REFRESH_SECONDS,
  type KnopkiBout,
  type KnopkiResults,
} from "@/lib/knopki-results";

function isResults(data: unknown): data is KnopkiResults {
  return Boolean(data && typeof data === "object" && Array.isArray((data as KnopkiResults).games));
}

function boutLine(bout: KnopkiBout): string {
  const [first, second, ...rest] = bout.players;
  const shared =
    first &&
    second &&
    rest.length === 0 &&
    first.score &&
    !second.score &&
    /[–—-]/.test(first.score);
  if (shared) return `${first.name} ${first.score} ${second.name}`;
  return bout.players
    .map((player) => (player.score ? `${player.name} ${player.score}` : player.name))
    .join(" · ");
}

export function KnopkiBoard({ initial }: { initial: KnopkiResults }) {
  const [results, setResults] = useState(initial);
  const [secondsLeft, setSecondsLeft] = useState(KNOPKI_REFRESH_SECONDS);
  const [refreshFailed, setRefreshFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let left = KNOPKI_REFRESH_SECONDS;
    let refreshing = false;

    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      try {
        const res = await fetch("/api/knopki/results", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data: unknown = await res.json();
        if (!isResults(data)) throw new Error("bad payload");
        if (cancelled) return;
        setResults(data);
        setRefreshFailed(false);
      } catch {
        if (!cancelled) setRefreshFailed(true);
      } finally {
        refreshing = false;
      }
    }

    const id = window.setInterval(() => {
      left -= 1;
      if (left < 0) {
        left = KNOPKI_REFRESH_SECONDS;
        void refresh();
      }
      if (!cancelled) setSecondsLeft(left);
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  return (
    <div id="page-knopki-board" className="space-y-6">
      <p className="text-sm text-muted tabular-nums">
        Обновление через {secondsLeft} с{refreshFailed ? " · не удалось" : ""}
      </p>
      {results.games.map((game) => {
        const hasBody = game.tables.length > 0 || game.rosters.length > 0 || game.bouts.length > 0;
        return (
          <section
            key={game.id}
            id={`knopki-${game.id}`}
            className="rounded-xl border border-border bg-surface p-5"
            aria-labelledby={`knopki-${game.id}-title`}
          >
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={`knopki-${game.id}-title`} className="text-base font-bold">
                {game.title}
              </h2>
              {game.sheetUrl ? (
                <a
                  href={game.sheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
                >
                  Таблица <ExternalLink className="h-3 w-3" />
                </a>
              ) : null}
            </div>
            {game.progress.length > 0 ? (
              <p className="mb-3 text-xs text-muted">{game.progress.join(" · ")}</p>
            ) : null}
            {game.error ? <p className="text-sm text-muted">{game.error}</p> : null}
            {!game.error && !hasBody ? (
              <p className="text-sm text-muted">
                {game.id === "isi" && !game.sheetUrl
                  ? "Таблицу ИСИ добавят в папку — раздел обновится сам."
                  : "Пока нет результатов"}
              </p>
            ) : null}
            {game.rosters.length > 0 ? (
              <ul className="mb-4 space-y-2">
                {game.rosters.map((roster) => (
                  <li key={roster.title} className="text-sm">
                    <span className="font-medium">{roster.title}</span>
                    {roster.note ? <span className="text-muted"> · {roster.note}</span> : null}
                    <span className="mt-0.5 block text-muted">{roster.names.join(", ")}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="space-y-4">
              {game.tables.map((table, tableIndex) => (
                <div key={`${table.title}-${tableIndex}`}>
                  {table.title ? <h3 className="mb-2 text-sm font-semibold">{table.title}</h3> : null}
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                          {table.columns.map((column) => (
                            <th
                              key={column}
                              className={`px-3 py-2 font-medium ${column === table.columns[1] ? "text-left" : "text-center"}`}
                            >
                              {column}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {table.rows.map((row, index) => (
                          <tr key={`${row[1]}-${index}`} className="hover:bg-surface/50">
                            {row.map((cell, cellIndex) => (
                              <td
                                key={`${table.columns[cellIndex]}-${cellIndex}`}
                                className={`px-3 py-2 ${
                                  cellIndex === 1 ? "text-left font-medium" : "text-center font-mono text-xs tabular-nums"
                                }`}
                              >
                                {cell || "—"}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
            {game.bouts.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {game.bouts.map((bout, index) => (
                  <li key={`${bout.label}-${index}`} className="text-sm">
                    <span className="font-mono text-xs text-muted">{bout.label}</span>
                    <span className="mx-2">{boutLine(bout)}</span>
                    {bout.status ? <span className="text-xs text-muted">{bout.status}</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
