"use client";

import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import {
  KNOPKI_REFRESH_SECONDS,
  type KnopkiBout,
  type KnopkiGame,
  type KnopkiGameId,
  type KnopkiResults,
  type KnopkiTable,
} from "@/lib/knopki-results";

const TAB_LABEL: Record<KnopkiGameId, string> = {
  ek: "ЭК",
  troika: "Тройки",
  sks: "СКС",
  isi: "ИСИ",
};

type BoardTab = "results" | KnopkiGameId;

const SECTION_ORDER: KnopkiGameId[] = ["ek", "troika", "sks", "isi"];

function isGameId(value: string): value is KnopkiGameId {
  return value === "ek" || value === "troika" || value === "sks" || value === "isi";
}

function tabFromHash(hash: string): BoardTab | null {
  const id = hash.replace(/^#/, "").toLowerCase();
  if (!id || id === "results" || id === "rank") return "results";
  if (isGameId(id)) return id;
  return null;
}

function isPlaceholderName(value: string): boolean {
  const name = value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  if (!name) return true;
  return /^(tbd\b|место\s*\d+)/i.test(name);
}

function placeNumber(value: string): number {
  const text = value.trim().replace(",", ".");
  if (!text) return Number.POSITIVE_INFINITY;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

function rankedRows(table: KnopkiTable): string[][] {
  const nameIndex = table.columns.findIndex((column) =>
    ["команда", "спиннер", "игрок"].includes(column.toLowerCase()),
  );
  const placeIndex = table.columns.findIndex((column) => column.toLowerCase() === "место");
  const kept = nameIndex < 0 ? table.rows : table.rows.filter((row) => !isPlaceholderName(row[nameIndex] ?? ""));
  if (placeIndex < 0) return kept;
  return kept
    .map((row, index) => ({ row, index }))
    .sort((a, b) => placeNumber(a.row[placeIndex] ?? "") - placeNumber(b.row[placeIndex] ?? "") || a.index - b.index)
    .map((item) => item.row);
}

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

function groupBouts(bouts: KnopkiBout[]): { hall: string; rounds: { round: string; bouts: KnopkiBout[] }[] }[] {
  const groups: { hall: string; rounds: { round: string; bouts: KnopkiBout[] }[] }[] = [];
  for (const bout of bouts) {
    let group = groups.find((item) => item.hall === bout.hall);
    if (!group) {
      group = { hall: bout.hall, rounds: [] };
      groups.push(group);
    }
    let round = group.rounds.find((item) => item.round === bout.round);
    if (!round) {
      round = { round: bout.round, bouts: [] };
      group.rounds.push(round);
    }
    round.bouts.push(bout);
  }
  return groups;
}

function heatNumber(round: string): number {
  const match = round.match(/Заход\s+(\d+)/);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
}

function heatTitle(round: string): string {
  return round.match(/Заход\s+\d+/)?.[0] ?? "";
}

/** Round text after the heat, e.g. «Раунд 1» from «Заход 1 · Раунд 1». */
function roundAside(round: string): string {
  return round.replace(/^Заход\s+\d+\s*·\s*/, "").trim();
}

function groupIsiByHeat(bouts: KnopkiBout[]): { title: string; bouts: KnopkiBout[] }[] {
  const ordered = bouts
    .map((bout, index) => ({ bout, index }))
    .sort((a, b) => heatNumber(a.bout.round) - heatNumber(b.bout.round) || a.index - b.index)
    .map((item) => item.bout);
  const groups: { title: string; bouts: KnopkiBout[] }[] = [];
  for (const bout of ordered) {
    const title = heatTitle(bout.round) || "Расписание";
    const last = groups[groups.length - 1];
    if (last?.title === title) last.bouts.push(bout);
    else groups.push({ title, bouts: [bout] });
  }
  return groups;
}

function BoutLine({ bout, aside }: { bout: KnopkiBout; aside?: string }) {
  const line = boutLine(bout);
  const note = [aside, bout.status].filter(Boolean).join(" · ");
  return (
    <li className="text-sm">
      {bout.hall ? <span className="font-medium">{bout.hall} · </span> : null}
      <span className="font-mono text-xs text-muted">{bout.label}</span>
      {line ? <span className="mx-2">{line}</span> : null}
      {note ? <span className="text-xs text-muted">{note}</span> : null}
    </li>
  );
}

function IsiHeatGroups({ bouts }: { bouts: KnopkiBout[] }) {
  return (
    <div className="space-y-4">
      {groupIsiByHeat(bouts).map((group) => {
        const asides = [...new Set(group.bouts.map((bout) => roundAside(bout.round)).filter(Boolean))];
        const shared = asides.length === 1 ? asides[0] : "";
        return (
          <div key={group.title}>
            <h4 className="mb-2 text-sm font-semibold">{group.title}</h4>
            {shared ? <p className="mb-1 text-xs font-medium text-muted">{shared}</p> : null}
            <ul className="space-y-2">
              {group.bouts.map((bout, index) => (
                <BoutLine key={`${bout.label}-${index}`} bout={bout} aside={shared ? "" : roundAside(bout.round)} />
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function BoutGroups({ bouts }: { bouts: KnopkiBout[] }) {
  return (
    <div className="space-y-4">
      {groupBouts(bouts).map((group) => (
        <div key={group.hall || group.rounds.map((round) => round.round).join("|") || "bouts"}>
          {group.hall ? <h4 className="mb-2 text-sm font-semibold">{group.hall}</h4> : null}
          {group.rounds.map((round) => (
            <div key={round.round || "round"} className="mb-3 last:mb-0">
              {round.round ? (
                <p className={`mb-1 ${group.hall ? "text-xs font-medium text-muted" : "text-sm font-semibold"}`}>
                  {round.round}
                </p>
              ) : null}
              <ul className="space-y-2">
                {round.bouts.map((bout, index) => (
                  <BoutLine key={`${bout.hall}-${bout.label}-${index}`} bout={bout} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function RankTable({ table }: { table: KnopkiTable }) {
  return (
    <div>
      {table.title ? <h4 className="mb-2 text-sm font-semibold">{table.title}</h4> : null}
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
  );
}

function ResultsPanel({ games }: { games: KnopkiGame[] }) {
  const ordered = SECTION_ORDER.flatMap((id) => {
    const game = games.find((item) => item.id === id);
    return game ? [game] : [];
  });
  return (
    <div id="knopki-results" role="tabpanel" aria-labelledby="knopki-tab-results" className="space-y-4">
      {ordered.map((game) => {
        const tables = game.tables
          .map((table) => ({ ...table, rows: rankedRows(table) }))
          .filter((table) => table.rows.length > 0);
        return (
          <section key={game.id} className="rounded-xl border border-border bg-surface p-4 sm:p-5">
            <h2 className="mb-3 text-base font-bold">{game.title}</h2>
            {game.error ? <p className="text-sm text-muted">{game.error}</p> : null}
            {!game.error && tables.length > 0 ? (
              <div className="space-y-4">
                {tables.map((table, index) => (
                  <RankTable key={`${table.title}-${index}`} table={table} />
                ))}
              </div>
            ) : null}
            {!game.error && tables.length === 0 ? <p className="text-sm text-muted">Пока нет результатов</p> : null}
          </section>
        );
      })}
    </div>
  );
}

function GamePanel({ game }: { game: KnopkiGame }) {
  const hasSchedule = game.rosters.length > 0 || game.bouts.length > 0;
  return (
    <section
      id={`knopki-${game.id}`}
      role="tabpanel"
      aria-labelledby={`knopki-tab-${game.id}`}
      className="rounded-xl border border-border bg-surface p-4 sm:p-5"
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
      {game.progress.length > 0 ? <p className="mb-3 text-xs text-muted">{game.progress.join(" · ")}</p> : null}
      {game.error ? <p className="text-sm text-muted">{game.error}</p> : null}
      {!game.error && game.id === "isi" && !game.sheetUrl ? (
        <p className="text-sm text-muted">Таблицу ИСИ добавят в папку — раздел обновится сам.</p>
      ) : null}
      {!game.error && (game.sheetUrl || game.id !== "isi") ? (
        <>
          <h3 className="mb-2 text-sm font-semibold">Положение</h3>
          {game.tables.length > 0 ? (
            <div className="space-y-4">
              {game.tables.map((table, tableIndex) => (
                <RankTable key={`${table.title}-${tableIndex}`} table={table} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">Пока нет результатов</p>
          )}

          <h3 className="mb-2 mt-6 text-sm font-semibold">Расписание</h3>
          {hasSchedule ? (
            <>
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
              {game.bouts.length > 0 ? (
                game.id === "isi" ? <IsiHeatGroups bouts={game.bouts} /> : <BoutGroups bouts={game.bouts} />
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted">Расписание появится с жеребьёвкой</p>
          )}
        </>
      ) : null}
    </section>
  );
}

export function KnopkiBoard({ initial }: { initial: KnopkiResults }) {
  const [results, setResults] = useState(initial);
  const [tab, setTab] = useState<BoardTab>("results");
  const [secondsLeft, setSecondsLeft] = useState(KNOPKI_REFRESH_SECONDS);
  const [refreshFailed, setRefreshFailed] = useState(false);

  useEffect(() => {
    const readHash = () => {
      const next = tabFromHash(window.location.hash);
      if (next) setTab(next);
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);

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

  function select(id: BoardTab) {
    setTab(id);
    const next = `${window.location.pathname}${window.location.search}#${id}`;
    window.history.replaceState(null, "", next);
  }

  const tabs: { id: BoardTab; label: string; aria: string }[] = [
    { id: "results", label: "Результаты", aria: "Ранжированные результаты" },
    ...results.games.map((item) => ({ id: item.id, label: TAB_LABEL[item.id], aria: item.title })),
  ];

  function onTabsKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex((item) => item.id === tab);
    if (index < 0) return;
    let next = index;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    const id = tabs[next]?.id;
    if (!id) return;
    select(id);
    document.getElementById(`knopki-tab-${id}`)?.focus();
  }

  const game = tab === "results" ? null : (results.games.find((item) => item.id === tab) ?? null);

  return (
    <div id="page-knopki-board" className="space-y-4">
      <div className="sticky top-14 z-30 -mx-4 border-b border-border bg-background/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
        <div role="tablist" aria-label="Разделы" className="flex gap-2 overflow-x-auto" onKeyDown={onTabsKeyDown}>
          {tabs.map((item) => {
            const selected = item.id === tab;
            return (
              <button
                key={item.id}
                id={`knopki-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={item.id === "results" ? "knopki-results" : `knopki-${item.id}`}
                aria-label={item.aria}
                tabIndex={selected ? 0 : -1}
                onClick={() => select(item.id)}
                className={`min-h-11 shrink-0 rounded-lg px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${
                  selected ? "bg-foreground text-background" : "bg-surface text-muted"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
      <p className="text-sm text-muted tabular-nums">
        Обновление через {secondsLeft} с{refreshFailed ? " · не удалось" : ""}
      </p>
      {tab === "results" ? <ResultsPanel games={results.games} /> : null}
      {game ? <GamePanel game={game} /> : null}
    </div>
  );
}
