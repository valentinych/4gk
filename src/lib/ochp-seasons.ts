/** Первый год сезона: 2025 → «2025/2026», заголовок ОЧП'26 */
export const OCHP_SEASON_START_MIN = 2017;
export const OCHP_SEASON_START_MAX = 2025;

/** Календарный год страницы регистрации. Не входит в архив сезонов (`/ochp/2027`). */
export const OCHP_REGISTRATION_YEAR = 2027;
export const OCHP_REGISTRATION_DATES = "16–18 апреля 2027";
export const OCHP_REGISTRATION_PLACE = "ADN Conference Center";

export function parseOchpSeasonStart(raw: string | null | undefined): number {
  const y = parseInt(String(raw ?? ""), 10);
  if (Number.isNaN(y)) return OCHP_SEASON_START_MAX;
  return Math.min(
    OCHP_SEASON_START_MAX,
    Math.max(OCHP_SEASON_START_MIN, y),
  );
}

/** Для query-параметра season: нет или невалидно → null */
export function parseOchpSeasonStartOptional(
  raw: string | null | undefined,
): number | null {
  if (raw == null || raw === "") return null;
  const y = parseInt(String(raw), 10);
  if (Number.isNaN(y)) return null;
  if (y < OCHP_SEASON_START_MIN || y > OCHP_SEASON_START_MAX) return null;
  return y;
}

/** Текущий ОЧП на портале (сезон 2025/2026) — API id = путь /tournament/:id */
export const OCHP_RATING_TOURNAMENT_ID_CURRENT = 13180;

/** ID турнира на rating.chgk.info по первому году сезона (архив) */
export const OCHP_RATING_TOURNAMENT_BY_SEASON: Partial<Record<number, number>> = {
  2017: 4853,
  2018: 5484,
  2021: 8178,
  2022: 8661,
  2023: 10468,
  2024: 11706,
};

/**
 * Сезоны, где на странице участников для всех команд показываем зачёт ЧСт
 * (например, когда все играли в польском зачёте — ОЧП 2023/2024).
 */
export const OCHP_SEASON_CHST_ALL_TEAMS: ReadonlySet<number> = new Set([2023]);

/** Сезоны без ОЧП: 2019/2020, 2020/2021 — чемпионат не проводился */
export const OCHP_SEASON_NO_CHAMPIONSHIP: ReadonlySet<number> = new Set([
  2019,
  2020,
]);

export function ochpSeasonHadNoChampionship(seasonStart: number | null): boolean {
  if (seasonStart == null) return false;
  return OCHP_SEASON_NO_CHAMPIONSHIP.has(seasonStart);
}

export function resolveOchpRatingTournamentId(
  seasonStart: number | null,
): number {
  if (seasonStart != null) {
    const mapped = OCHP_RATING_TOURNAMENT_BY_SEASON[seasonStart];
    if (mapped != null) return mapped;
  }
  return OCHP_RATING_TOURNAMENT_ID_CURRENT;
}

export function ochpRatingPublicUrl(tournamentId: number): string {
  return `https://rating.chgk.info/tournament/${tournamentId}`;
}

/** Трансляция ЧГК на haza.online для текущего ОЧП на портале */
export const OCHP_CHGK_HAZA_BROADCAST_CURRENT = 641;

/** ID трансляции haza по первому году сезона (архив) — см. get_bcast_results.php */
export const OCHP_CHGK_HAZA_BROADCAST_BY_SEASON: Partial<Record<number, number>> = {
  2024: 583,
};

export function resolveOchpChgkHazaBroadcastId(
  seasonStart: number | null,
): number {
  if (seasonStart != null) {
    const b = OCHP_CHGK_HAZA_BROADCAST_BY_SEASON[seasonStart];
    if (b != null) return b;
  }
  return OCHP_CHGK_HAZA_BROADCAST_CURRENT;
}

/** Разрешённые id для /api/ochp/haza (не пускаем произвольный proxy) */
export function ochpChgkHazaBroadcastAllowlist(): number[] {
  const s = new Set<number>([OCHP_CHGK_HAZA_BROADCAST_CURRENT]);
  for (const id of Object.values(OCHP_CHGK_HAZA_BROADCAST_BY_SEASON)) {
    if (typeof id === "number") s.add(id);
  }
  return [...s];
}

/** Участники из rating+haza (ЧСт), а не из Google Sheets */
export function ochpParticipantsFromRatingSeasons(): number[] {
  return Object.keys(OCHP_CHGK_HAZA_BROADCAST_BY_SEASON)
    .map((k) => parseInt(k, 10))
    .filter(
      (y) =>
        OCHP_RATING_TOURNAMENT_BY_SEASON[y] != null &&
        OCHP_CHGK_HAZA_BROADCAST_BY_SEASON[y] != null,
    );
}

/** Архивный турнир в рейтинге есть, но трансляции haza нет — участники только из API рейтинга */
export function ochpParticipantsFromRatingApiOnly(
  seasonStart: number | null,
): boolean {
  if (seasonStart == null) return false;
  if (OCHP_RATING_TOURNAMENT_BY_SEASON[seasonStart] == null) return false;
  return !ochpParticipantsFromRatingSeasons().includes(seasonStart);
}

export function formatOchpSeasonRange(seasonStart: number): string {
  return `${seasonStart}/${seasonStart + 1}`;
}

/** Календарный год чемпионата: для пары сезонов 2025/2026 → «2026». */
export function formatOchpChampionshipYear(seasonStart: number): string {
  return String(seasonStart + 1);
}

/** Двузначный год окончания сезона для «ОЧП'26» */
export function ochpYearSuffix(seasonStart: number): string {
  return String(seasonStart + 1).slice(-2);
}

export function ochpSeasonOptions(): number[] {
  const out: number[] = [];
  for (let y = OCHP_SEASON_START_MIN; y <= OCHP_SEASON_START_MAX; y++) {
    out.push(y);
  }
  return out.reverse();
}

/** Годы в переключателе: 2027, затем чемпионатские годы сезонов (2026 … 2018). */
export function ochpChampionshipYearList(): number[] {
  return [
    OCHP_REGISTRATION_YEAR,
    ...ochpSeasonOptions().map((start) => start + 1),
  ];
}

export function isKnownOchpChampionshipYear(year: number): boolean {
  if (!Number.isInteger(year)) return false;
  if (year === OCHP_REGISTRATION_YEAR) return true;
  const start = year - 1;
  return start >= OCHP_SEASON_START_MIN && start <= OCHP_SEASON_START_MAX;
}

/** Четырёхзначный slug известного года чемпионата, иначе null. */
export function parseKnownOchpYearSlug(slug: string): number | null {
  if (!/^\d{4}$/.test(slug)) return null;
  const year = Number(slug);
  return isKnownOchpChampionshipYear(year) ? year : null;
}

export function isOchpYearPathname(pathname: string): boolean {
  const m = /^\/ochp\/(\d{4})$/.exec(pathname);
  if (!m) return false;
  return parseKnownOchpYearSlug(m[1]) != null;
}

export function ochpYearHref(year: number): string {
  return `/ochp/${year}`;
}

/** Дата и место на плитке года, если они уже заданы в данных сезона. */
export function ochpYearIndexLine(year: number): string | null {
  if (year !== OCHP_REGISTRATION_YEAR) return null;
  return `${OCHP_REGISTRATION_DATES} · ${OCHP_REGISTRATION_PLACE}`;
}

/**
 * Диапазон дат турнира как на странице рейтинга (ru-RU).
 * `dateStart` / `dateEnd` — ISO-строки из api.rating.chgk.info.
 */
export function formatOchpTournamentDateRange(
  dateStart: string,
  dateEnd: string,
): string {
  const ds = new Date(dateStart);
  const de = new Date(dateEnd);
  return `${ds.toLocaleDateString("ru-RU", { day: "numeric", month: "long" })} – ${de.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}`;
}

export interface OchpLandingTile {
  slug: string;
  emoji: string;
  title: string;
  /** `https://...` — внешняя; путь с `/` — внутренняя (например `/ochp/rating-page?season=2024`); без href — `/ochp/[slug]` */
  href?: string;
}

/** Плитки, видимые при любом выбранном сезоне на /ochp */
export const OCHP_GLOBAL_TILES: OchpLandingTile[] = [
  { slug: "stats", emoji: "📊", title: "Общая статистика" },
];

/** Плитки только на `/ochp/2027`. Не сеются в виджеты текущего сезона и не попадают в архив. */
export const OCHP_2027_TILES: OchpLandingTile[] = [
  {
    slug: "about",
    emoji: "ℹ️",
    title: "О турнире",
    href: `/ochp/${OCHP_REGISTRATION_YEAR}/about`,
  },
  {
    slug: "teams",
    emoji: "👥",
    title: "Участники турнира",
    href: `/ochp/${OCHP_REGISTRATION_YEAR}/teams`,
  },
];

/** Current-season tiles on `/ochp/2026`. href omitted → `/ochp/[slug]`. */
export function buildOchpCurrentSeasonTiles(): OchpLandingTile[] {
  const y = ochpYearSuffix(OCHP_SEASON_START_MAX);
  return [
    { slug: "schedule", emoji: "🗓️", title: `Расписание ОЧП'${y}` },
    { slug: "rating-page", emoji: "🌐", title: "Страница турнира на сайте рейтинга" },
    { slug: "participants", emoji: "👥", title: `Список участников ОЧП'${y}` },
    { slug: "rules", emoji: "📜", title: `Положение ОЧП'${y}` },
    { slug: "results-chgk", emoji: "❓", title: "Результаты Что? Где? Когда?" },
    { slug: "results-brain", emoji: "🧠", title: "Результаты Брэйн-Ринга" },
    { slug: "results-storm", emoji: "⚡", title: "Результаты Мозгового Штурма" },
    {
      slug: "appeals",
      emoji: "⚖️",
      title: "Апелляции на ЧГК",
      href: "https://docs.google.com/forms/u/1/d/e/1FAIpQLSeAGwAPKBgtASfzkZGMQ_KocQNnnNahXuv_azY_hZ8cyV3Lbg/viewform?usp=send_form",
    },
    {
      slug: "sync-signup",
      emoji: "🎯",
      title: "Заявка на синхрон в пятницу 20.03",
      href: "https://forms.gle/1M2ACrutmUEeWgMt8",
    },
    {
      slug: "rosters",
      emoji: "📋",
      title: `Подача составов на ОЧП'${y}`,
      href: "https://forms.gle/aqzNpBBmYTYDWcfZ7",
    },
    {
      slug: "legionnaires",
      emoji: "🔍",
      title: `Поиск легионеров на ОЧП'${y}`,
      href: "https://t.me/chgkpolska/85",
    },
    { slug: "food", emoji: "🍽️", title: "Где поесть рядом с МПИ" },
    {
      slug: "excursions",
      emoji: "🏛️",
      title: "Запись на экскурсии по Варшаве",
      href: "https://t.me/chgkpolska/89",
    },
    {
      slug: "fantasy",
      emoji: "🔮",
      title: "Фэнтези ОЧП",
      href: "https://fantasy.razumau.net/tournaments/pl-2026",
    },
  ];
}

export function ochpLandingTileHref(tile: OchpLandingTile): string {
  return tile.href ?? `/ochp/${tile.slug}`;
}

/**
 * Плитки на главной /ochp для архивных сезонов (всё кроме 2025/2026).
 * Ключ — первый год сезона (как в ?season=2024). Добавляйте записи по одной плитке.
 *
 * Пример:
 *   2024: [{ slug: "schedule", emoji: "🗓️", title: "Расписание ОЧП'25" }],
 */
export const OCHP_ARCHIVE_TILES: Partial<
  Record<number, OchpLandingTile[]>
> = {
  2017: [
    {
      slug: "rating-page",
      emoji: "🌐",
      title: "Страница турнира на сайте рейтинга",
      href: "/ochp/rating-page?season=2017",
    },
    {
      slug: "results-chgk",
      emoji: "❓",
      title: "Результаты Что? Где? Когда?",
      href: "/ochp/results-chgk?season=2017",
    },
    {
      slug: "participants",
      emoji: "👥",
      title: "Список участников ОЧП'18",
      href: "/ochp/participants?season=2017",
    },
  ],
  2018: [
    {
      slug: "rating-page",
      emoji: "🌐",
      title: "Страница турнира на сайте рейтинга",
      href: "/ochp/rating-page?season=2018",
    },
    {
      slug: "results-chgk",
      emoji: "❓",
      title: "Результаты Что? Где? Когда?",
      href: "/ochp/results-chgk?season=2018",
    },
    {
      slug: "participants",
      emoji: "👥",
      title: "Список участников ОЧП'19",
      href: "/ochp/participants?season=2018",
    },
  ],
  2021: [
    {
      slug: "rating-page",
      emoji: "🌐",
      title: "Страница турнира на сайте рейтинга",
      href: "/ochp/rating-page?season=2021",
    },
    {
      slug: "results-chgk",
      emoji: "❓",
      title: "Результаты Что? Где? Когда?",
      href: "/ochp/results-chgk?season=2021",
    },
    {
      slug: "participants",
      emoji: "👥",
      title: "Список участников ОЧП'22",
      href: "/ochp/participants?season=2021",
    },
  ],
  2022: [
    {
      slug: "rating-page",
      emoji: "🌐",
      title: "Страница турнира на сайте рейтинга",
      href: "/ochp/rating-page?season=2022",
    },
    {
      slug: "results-chgk",
      emoji: "❓",
      title: "Результаты Что? Где? Когда?",
      href: "/ochp/results-chgk?season=2022",
    },
    {
      slug: "participants",
      emoji: "👥",
      title: "Список участников ОЧП'23",
      href: "/ochp/participants?season=2022",
    },
  ],
  2023: [
    {
      slug: "rating-page",
      emoji: "🌐",
      title: "Страница турнира на сайте рейтинга",
      href: "/ochp/rating-page?season=2023",
    },
    {
      slug: "results-chgk",
      emoji: "❓",
      title: "Результаты Что? Где? Когда?",
      href: "/ochp/results-chgk?season=2023",
    },
    {
      slug: "participants",
      emoji: "👥",
      title: "Список участников ОЧП'24",
      href: "/ochp/participants?season=2023",
    },
  ],
  2024: [
    {
      slug: "rating-page",
      emoji: "🌐",
      title: "Страница турнира на сайте рейтинга",
      href: "/ochp/rating-page?season=2024",
    },
    {
      slug: "results-chgk",
      emoji: "❓",
      title: "Результаты Что? Где? Когда?",
      href: "/ochp/results-chgk?season=2024",
    },
    {
      slug: "participants",
      emoji: "👥",
      title: "Список участников ОЧП'25",
      href: "/ochp/participants?season=2024",
    },
  ],
};
