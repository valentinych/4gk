"use client";

import { useEffect, useMemo, useState } from "react";
import { isOchp2027Status, type Ochp2027Status } from "@/lib/ochp-2027-status";
import { formatWarsawDateTimeWithSeconds } from "@/lib/time";

type PublicTeam = {
  id: string;
  teamChgkId: number | null;
  name: string;
  city: string;
  createdAt: string;
  rating: number | null;
  ratingFallback?: boolean;
  ratingFallbackDate?: string | null;
  polish?: boolean;
  status: Ochp2027Status | null;
  withdrawnAt?: string | null;
};

type SortKey = "n" | "name" | "id" | "city" | "rating" | "time" | "quota" | "polish" | "list";
type SortDir = "asc" | "desc";
type SortState = { key: SortKey; dir: SortDir };

const STATUS_BADGE_CLASS: Record<Ochp2027Status, string> = {
  "польская квота": "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200",
  "общий рейтинг": "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200",
  "первые заявившиеся":
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200",
  "вайлд-кард":
    "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200",
  "лист ожидания": "border-border bg-surface text-muted",
};

const COLUMNS: { key: SortKey; label: string; align?: "right" }[] = [
  { key: "n", label: "№" },
  { key: "name", label: "Команда" },
  { key: "id", label: "ID" },
  { key: "city", label: "Город" },
  { key: "rating", label: "Рейтинг", align: "right" },
  { key: "time", label: "Время", align: "right" },
  { key: "quota", label: "Квота" },
  { key: "polish", label: "Польша" },
  { key: "list", label: "Список" },
];

function missingLast(aMissing: boolean, bMissing: boolean, diff: number): number {
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  return diff;
}

function compareText(a: string, b: string, sign: number): number {
  return a.localeCompare(b, "ru") * sign;
}

function StatusBadge({ status }: { status: string | null | undefined }) {
  if (!isOchp2027Status(status)) return null;
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-1.5 py-0.5 text-xs font-medium leading-none ${STATUS_BADGE_CLASS[status]}`}
    >
      {status}
    </span>
  );
}

function PolishFlag() {
  return (
    <span
      className="inline-block h-4 w-4 shrink-0 overflow-hidden rounded-full border border-border align-middle"
      title="Польша"
      role="img"
      aria-label="Польша"
    >
      <span className="block h-1/2 w-full bg-[#ffffff]" />
      <span className="block h-1/2 w-full bg-red-500" />
    </span>
  );
}

function defaultRows(teams: PublicTeam[]): PublicTeam[] {
  const active: PublicTeam[] = [];
  const withdrawn: PublicTeam[] = [];
  for (const team of teams) {
    if (team.withdrawnAt) withdrawn.push(team);
    else active.push(team);
  }
  return [...active, ...withdrawn];
}

function compareTeams(a: PublicTeam, b: PublicTeam, sort: SortState, index: Map<string, number>): number {
  const sign = sort.dir === "asc" ? 1 : -1;
  switch (sort.key) {
    case "n":
      return ((index.get(a.id) ?? 0) - (index.get(b.id) ?? 0)) * sign;
    case "name":
      return compareText(a.name, b.name, sign);
    case "id":
      return missingLast(a.teamChgkId == null, b.teamChgkId == null, ((a.teamChgkId ?? 0) - (b.teamChgkId ?? 0)) * sign);
    case "city":
      return compareText(a.city?.trim() || "", b.city?.trim() || "", sign);
    case "rating":
      return missingLast(a.rating == null, b.rating == null, ((a.rating ?? 0) - (b.rating ?? 0)) * sign);
    case "time": {
      const av = a.createdAt ? Date.parse(a.createdAt) : Number.NaN;
      const bv = b.createdAt ? Date.parse(b.createdAt) : Number.NaN;
      return missingLast(Number.isNaN(av), Number.isNaN(bv), (av - bv) * sign);
    }
    case "quota":
      return compareText(a.status ?? "", b.status ?? "", sign);
    case "polish":
      return ((a.polish ? 1 : 0) - (b.polish ? 1 : 0)) * sign;
    case "list":
      return ((a.withdrawnAt ? 1 : 0) - (b.withdrawnAt ? 1 : 0)) * sign;
  }
}

function hasQuotaBadge(team: PublicTeam): boolean {
  return isOchp2027Status(team.status);
}

function RatingValue({ team }: { team: PublicTeam }) {
  if (team.rating == null) return "—";
  if (!team.ratingFallback) return team.rating;
  const date = team.ratingFallbackDate?.trim();
  const title = date ? `Релиз ${date}` : "Не релиз 31.12.2026";
  return (
    <span className="text-red-600 dark:text-red-400" title={title}>
      {team.rating}
    </span>
  );
}

function TeamRow({ team, index }: { team: PublicTeam; index: Map<string, number> }) {
  const struck = team.withdrawnAt ? "line-through" : "";
  return (
    <tr>
      <td className="px-4 py-3 tabular-nums text-muted">{(index.get(team.id) ?? 0) + 1}</td>
      <td className="px-4 py-3">
        {team.withdrawnAt && <span className="sr-only">Убрана из списка. </span>}
        <span className={`font-medium whitespace-nowrap ${struck}`}>{team.name}</span>
      </td>
      <td className="px-4 py-3 tabular-nums text-muted">{team.teamChgkId ?? "—"}</td>
      <td className={`px-4 py-3 text-muted ${struck}`}>{team.city?.trim() || "—"}</td>
      <td className={`px-4 py-3 text-right tabular-nums text-muted ${struck}`}>
        <RatingValue team={team} />
      </td>
      <td className={`px-4 py-3 text-right ${struck}`}>
        {team.createdAt ? (
          <time dateTime={team.createdAt} className="text-xs text-muted tabular-nums">
            {formatWarsawDateTimeWithSeconds(team.createdAt)}
          </time>
        ) : (
          <span className="text-xs text-muted">—</span>
        )}
      </td>
      <td className="px-4 py-3">
        <StatusBadge status={team.status} />
        {!isOchp2027Status(team.status) && <span className="text-muted">—</span>}
      </td>
      <td className="px-4 py-3">{team.polish ? <PolishFlag /> : <span className="text-muted">—</span>}</td>
      <td className={`px-4 py-3 text-muted ${struck}`}>{team.withdrawnAt ? "убрана" : "в списке"}</td>
    </tr>
  );
}

function SortableTh({
  label,
  column,
  sort,
  align,
  onSort,
}: {
  label: string;
  column: SortKey;
  sort: SortState | null;
  align?: "right";
  onSort: (key: SortKey) => void;
}) {
  const active = sort?.key === column ? sort : null;
  return (
    <th
      scope="col"
      aria-sort={active ? (active.dir === "asc" ? "ascending" : "descending") : "none"}
      className={`px-4 py-2 font-semibold ${align === "right" ? "text-right" : "text-left"}`}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className="inline-flex cursor-pointer items-center gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        {label}
        <span aria-hidden="true" className="text-[10px] normal-case leading-none">
          {active ? (active.dir === "asc" ? "▲" : "▼") : "↕"}
        </span>
      </button>
    </th>
  );
}

export function OchpSecretClient() {
  const [teams, setTeams] = useState<PublicTeam[] | null>(null);
  const [ratingReleaseDate, setRatingReleaseDate] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sort, setSort] = useState<SortState | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ochp/2027", { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json()) as { teams?: PublicTeam[]; ratingReleaseDate?: string; error?: string };
        if (!res.ok) throw new Error(data.error || "Не удалось загрузить заявки");
        if (!cancelled) {
          setTeams(Array.isArray(data.teams) ? data.teams : []);
          setRatingReleaseDate(data.ratingReleaseDate ?? null);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : "Не удалось загрузить заявки");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const orderedDefault = useMemo(() => (teams ? defaultRows(teams) : []), [teams]);
  const index = useMemo(() => new Map(orderedDefault.map((team, i) => [team.id, i])), [orderedDefault]);
  const rows = useMemo(() => {
    if (!sort) return orderedDefault;
    return [...orderedDefault].sort((a, b) => compareTeams(a, b, sort, index));
  }, [orderedDefault, sort, index]);
  const withBadge = useMemo(() => rows.filter(hasQuotaBadge), [rows]);
  const withoutBadge = useMemo(() => rows.filter((team) => !hasQuotaBadge(team)), [rows]);
  const showSplit = withBadge.length > 0 && withoutBadge.length > 0;

  function onSort(key: SortKey) {
    setSort((prev) => {
      if (prev?.key !== key) {
        const descFirst = key === "rating" || key === "time" || key === "id" || key === "n";
        return { key, dir: descFirst ? "desc" : "asc" };
      }
      return { key, dir: prev.dir === "desc" ? "asc" : "desc" };
    });
  }

  return (
    <div id="page-ochp-secret" className="space-y-4">
      {loadError && (
        <p role="alert" className="rounded-xl border border-border bg-surface px-4 py-3 text-sm">
          {loadError}
        </p>
      )}
      {!teams && !loadError && <p className="text-sm text-muted">Загрузка…</p>}
      {teams && (
        <>
          {ratingReleaseDate && (
            <p className="text-xs text-muted">Рейтинг команд — релиз {ratingReleaseDate}.</p>
          )}
          {rows.length === 0 ? (
            <p className="text-sm text-muted">Пока никто не заявился.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-xs font-semibold uppercase tracking-wide text-muted">
                    {COLUMNS.map((column) => (
                      <SortableTh
                        key={column.key}
                        label={column.label}
                        column={column.key}
                        sort={sort}
                        align={column.align}
                        onSort={onSort}
                      />
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {withBadge.map((team) => (
                    <TeamRow key={team.id} team={team} index={index} />
                  ))}
                  {showSplit && (
                    <tr>
                      <td
                        colSpan={COLUMNS.length}
                        className="border-y-2 border-foreground/30 bg-background px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted"
                      >
                        Без плашки
                      </td>
                    </tr>
                  )}
                  {withoutBadge.map((team) => (
                    <TeamRow key={team.id} team={team} index={index} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
