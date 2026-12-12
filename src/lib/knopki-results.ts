import { parseCsv } from "@/lib/google-sheets";

/** Public folder with the live workbooks: ЭК, ТР, СКС, ИСИ. */
export const KNOPKI_FOLDER_ID = "10VofT_OguJm1WD4MbOqLwSeFlGNFwQ8e";

export const KNOPKI_REFRESH_SECONDS = 20;

const FOLDER_URL = `https://drive.google.com/embeddedfolderview?id=${KNOPKI_FOLDER_ID}`;

export type KnopkiGameId = "ek" | "troika" | "sks" | "isi";

export interface KnopkiTable {
  title: string;
  columns: string[];
  rows: string[][];
}

export interface KnopkiPlayer {
  name: string;
  score: string;
}

export interface KnopkiBout {
  label: string;
  status: string;
  players: KnopkiPlayer[];
}

export interface KnopkiRoster {
  title: string;
  note: string;
  names: string[];
}

export interface KnopkiGame {
  id: KnopkiGameId;
  title: string;
  sheetUrl: string | null;
  progress: string[];
  tables: KnopkiTable[];
  rosters: KnopkiRoster[];
  bouts: KnopkiBout[];
  error: string | null;
}

export interface KnopkiResults {
  updatedAt: string;
  games: KnopkiGame[];
}

const GAMES: { id: KnopkiGameId; title: string; match: (name: string) => boolean }[] = [
  {
    id: "ek",
    title: "Эрудит-квартет",
    match: (name) => name === "эк" || name.startsWith("эк ") || name.includes("эрудит"),
  },
  {
    id: "troika",
    title: "Тройки",
    match: (name) => name === "тр" || name.startsWith("тр ") || name.includes("трой"),
  },
  {
    id: "sks",
    title: "Спина к спине",
    match: (name) => name === "скс" || name.includes("спин"),
  },
  {
    id: "isi",
    title: "ИСИ",
    match: (name) => name === "иси" || name.includes("своя"),
  },
];

const NAME_HEADERS = new Set(["команда", "спиннер", "игрок"]);

function clean(value: string): string {
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

/** Sheet seeds and unfinished slots, not a published participant. */
function isRealName(value: string): boolean {
  const name = clean(value);
  if (!name || /^\d+(?:[.,]\d+)?$/.test(name)) return false;
  return !/^(tbd\b|q\d+|w\d+|x\d+|a\d+|b\d+|c\d+|d\d+|i\d+\b|место\s*\d+|альфа\s*\d+|бета\s*\d+|гамма\s*\d+|дельта\s*\d+|алеф\s*\d+|бет\s*\d+|гимель\s*\d+|далет\s*\d+|лучшая вторая|другая вторая)/i.test(
    name,
  );
}

function isWaiting(status: string): boolean {
  const text = clean(status).toLowerCase();
  return (
    !text ||
    text.includes("не начат") ||
    text.includes("ожидан") ||
    text.includes("ждём") ||
    text.includes("ждем")
  );
}

function sheetUrl(id: string): string {
  return `https://docs.google.com/spreadsheets/d/${id}/edit`;
}

async function fetchUrl(url: string): Promise<string> {
  const res = await fetch(url, {
    cache: "no-store",
    redirect: "follow",
    headers: { "User-Agent": "Mozilla/5.0 4gk.pl" },
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  if (!res.ok || text.slice(0, 800).toLowerCase().includes("accounts.google.com")) {
    throw new Error(`Не удалось прочитать ${url}`);
  }
  return text;
}

function listFolderFiles(html: string): { name: string; id: string }[] {
  const files: { name: string; id: string }[] = [];
  for (const match of html.matchAll(
    /id="entry-([a-zA-Z0-9_-]+)"[\s\S]{0,1500}?flip-entry-title[^>]*>([^<]+)/g,
  )) {
    files.push({ id: match[1], name: clean(match[2]) });
  }
  return files;
}

function listSheetTabs(html: string): { name: string; gid: string }[] {
  const tabs: { name: string; gid: string }[] = [];
  for (const match of html.matchAll(
    /items\.push\(\{name: "([^"]+)", pageUrl: "[^"]*?gid=(\d+)/g,
  )) {
    tabs.push({ name: match[1], gid: match[2] });
  }
  return tabs;
}

async function readSheet(fileId: string, gid: string): Promise<string[][]> {
  const csv = await fetchUrl(
    `https://docs.google.com/spreadsheets/d/${fileId}/export?format=csv&gid=${gid}`,
  );
  if (csv.slice(0, 200).toLowerCase().includes("<html")) {
    throw new Error(`Таблица ${fileId} не отдаёт CSV`);
  }
  return parseCsv(csv);
}

function progressLines(rows: string[][]): string[] {
  const found: string[] = [];
  for (const row of rows) {
    for (const cell of row) {
      const text = clean(cell);
      if (!text || /tbd/i.test(text) || text.startsWith("№")) continue;
      const counted = text.match(/(?:Окончено\s+боёв|Учтено\s+боёв)\s+\d+\s+из\s+\d+/i);
      const players = text.match(/\d+\s+из\s+\d+\s+игроков/i);
      const short = text.match(/Окончено\s+\d+\s+из\s+\d+/i);
      const round =
        /^(Раунд|Финал)/i.test(text) && text.length < 48 && /\d+\s+из\s+\d+/.test(text) ? text : null;
      const line = counted?.[0] ?? players?.[0] ?? round ?? short?.[0];
      if (line) found.push(clean(line));
    }
  }
  return dedupeProgress(found).slice(0, 6);
}

/** «Окончено боёв N из M» and the shorter «Окончено N из M» are one fact. */
function dedupeProgress(lines: string[]): string[] {
  const best = new Map<string, string>();
  const order: string[] = [];
  for (const line of lines) {
    const count = line.match(/^(?:Окончено(?:\s+боёв)?|Учтено\s+боёв)\s+(\d+)\s+из\s+(\d+)$/i);
    const key = count ? `${/учтено/i.test(line) ? "учтено" : "окончено"}:${count[1]}:${count[2]}` : line;
    const prev = best.get(key);
    if (!prev) {
      best.set(key, line);
      order.push(key);
      continue;
    }
    if (/боёв/i.test(line) && !/боёв/i.test(prev)) best.set(key, line);
  }
  return order.map((key) => best.get(key) ?? key);
}

function columnEnd(header: string[], from: number, to: number): number {
  let end = from;
  let scoreEnd = -1;
  for (let c = from; c < to; c++) {
    const label = clean(header[c] ?? "");
    if (!label) break;
    if (c > from && label.toLowerCase() === "жребий") break;
    end = c + 1;
    const key = label.toLowerCase();
    if (key === "очки" || key === "итого" || key === "сумма") scoreEnd = end;
  }
  return scoreEnd > from + 1 ? scoreEnd : end;
}

function titleAbove(rows: string[][], headerRow: number, col: number): string {
  for (let r = headerRow - 1; r >= Math.max(0, headerRow - 3); r--) {
    const cell = clean(rows[r]?.[col] ?? "");
    if (cell && cell.toLowerCase() !== "место") return cell;
  }
  return "";
}

/** Standing blocks whose header is Место + Команда/Спиннер/Игрок. */
export function tablesFromGrid(rows: string[][]): KnopkiTable[] {
  const tables: KnopkiTable[] = [];
  for (let r = 0; r < rows.length; r++) {
    const header = rows[r] ?? [];
    const starts: number[] = [];
    for (let c = 0; c < header.length - 1; c++) {
      if (clean(header[c]).toLowerCase() === "место" && NAME_HEADERS.has(clean(header[c + 1]).toLowerCase())) {
        starts.push(c);
      }
    }
    if (!starts.length) continue;

    for (let s = 0; s < starts.length; s++) {
      const from = starts[s];
      const to = s + 1 < starts.length ? starts[s + 1] : header.length;
      const end = columnEnd(header, from, to);
      const columns = header.slice(from, end).map(clean);
      const body: string[][] = [];
      for (let i = r + 1; i < rows.length; i++) {
        const line = rows[i] ?? [];
        const nextIsHeader =
          clean(line[from]).toLowerCase() === "место" &&
          NAME_HEADERS.has(clean(line[from + 1] ?? "").toLowerCase());
        if (nextIsHeader) break;
        const place = clean(line[from] ?? "");
        const name = clean(line[from + 1] ?? "");
        if (!place && !name) break;
        if (!isRealName(name)) continue;
        body.push(columns.map((_, k) => clean(line[from + k] ?? "")));
      }
      if (!body.length) continue;
      tables.push({ title: titleAbove(rows, r, from), columns, rows: body });
    }
  }
  return tables;
}

function parseEkBouts(rows: string[][]): KnopkiBout[] {
  const bouts: KnopkiBout[] = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const cols = row
      .map((cell, index) => ({ cell: clean(cell), index }))
      .filter((item) => item.index < 4 && /^E\d+$/.test(item.cell));
    if (cols.length < 2) continue;

    const teamRows: string[][] = [];
    let statusRow = -1;
    let round = "";
    for (let i = r + 1; i < rows.length && i < r + 8; i++) {
      const line = rows[i] ?? [];
      const statusLike = line.slice(0, 4).some((cell) => /бой/i.test(clean(cell)));
      if (statusLike) {
        statusRow = i;
        round = line.map(clean).find((cell) => /^(Раунд|Финал)/i.test(cell) && cell.length < 48) ?? "";
        break;
      }
      teamRows.push(line);
    }
    if (statusRow < 0) continue;

    for (const col of cols) {
      const players = teamRows
        .map((line) => clean(line[col.index] ?? ""))
        .filter(Boolean)
        .map((name) => ({ name, score: "" }));
      const status = clean(rows[statusRow]?.[col.index] ?? "");
      if (!players.some((player) => isRealName(player.name))) continue;
      if (isWaiting(status) && players.every((player) => !isRealName(player.name))) continue;
      bouts.push({
        label: round ? `${round} · ${col.cell}` : col.cell,
        status,
        players: players.filter((player) => isRealName(player.name)),
      });
    }
  }
  return bouts;
}

function parsePairBouts(rows: string[][]): KnopkiBout[] {
  const bouts: KnopkiBout[] = [];
  for (let r = 0; r < rows.length; r++) {
    const header = (rows[r] ?? []).map(clean);
    const red = header.indexOf("Красные");
    const white = header.indexOf("Белые");
    const score = header.indexOf("Счёт");
    if (red < 0 || white < 0 || score < 0) continue;
    const statusCol = header.findIndex((cell) => cell === "Статус" || cell === "Победитель");
    for (let i = r + 1; i < rows.length; i++) {
      const line = (rows[i] ?? []).map(clean);
      if (line.includes("Красные") && line.includes("Белые")) break;
      const left = line[red] ?? "";
      const right = line[white] ?? "";
      if (!left && !right) {
        if (line.every((cell) => !cell)) break;
        continue;
      }
      const status = statusCol >= 0 ? line[statusCol] ?? "" : "";
      if (!isRealName(left) && !isRealName(right)) continue;
      const players: KnopkiPlayer[] = [];
      if (isRealName(left)) players.push({ name: left, score: line[score] ?? "" });
      if (isRealName(right)) players.push({ name: right, score: "" });
      bouts.push({
        label: line[0] ?? "",
        status,
        players,
      });
    }
  }
  return bouts;
}

function parseSpinnerBouts(rows: string[][]): KnopkiBout[] {
  const bouts: KnopkiBout[] = [];
  for (let r = 0; r < rows.length; r++) {
    const header = (rows[r] ?? []).map(clean);
    if (!header.includes("Спиннер 1") || !header.includes("Статус")) continue;
    const statusCol = header.indexOf("Статус");
    const boutCol = header.indexOf("Бой");
    const nameCols = header
      .map((cell, index) => ({ cell, index }))
      .filter((item) => /^Спиннер\s*\d+$/.test(item.cell));
    for (let i = r + 1; i < rows.length; i++) {
      const line = (rows[i] ?? []).map(clean);
      if (line.includes("Спиннер 1") && line.includes("Статус")) break;
      const id = boutCol >= 0 ? line[boutCol] ?? "" : "";
      if (!/^S\d+$/i.test(id)) {
        if (line.every((cell) => !cell)) break;
        continue;
      }
      const players = nameCols
        .map((col) => ({
          name: line[col.index] ?? "",
          score: line[col.index + 1] ?? "",
        }))
        .filter((player) => isRealName(player.name));
      if (!players.length) continue;
      bouts.push({ label: id, status: line[statusCol] ?? "", players });
    }
  }
  return bouts;
}

function parseTroikaRosters(rows: string[][]): KnopkiRoster[] {
  const rosters: KnopkiRoster[] = [];
  for (let r = 0; r < rows.length; r++) {
    const header = (rows[r] ?? []).map(clean);
    const groupCols = header
      .map((cell, index) => ({ cell, index }))
      .filter((item) => item.index > 0 && item.cell.startsWith("Группа "));
    if (clean(header[0]) !== "Группа" || groupCols.length < 2) continue;
    const stage = clean(rows[r - 1]?.[0] ?? "");
    let noteRow = -1;
    const members = groupCols.map(() => [] as string[]);
    for (let i = r + 1; i < rows.length && i < r + 8; i++) {
      const line = (rows[i] ?? []).map(clean);
      if (line[0] === "Сыграно") {
        noteRow = i;
        break;
      }
      groupCols.forEach((col, idx) => {
        const name = line[col.index] ?? "";
        if (name) members[idx].push(name);
      });
    }
    groupCols.forEach((col, idx) => {
      const names = members[idx].filter(isRealName);
      if (!names.length) return;
      const note = noteRow >= 0 ? clean(rows[noteRow]?.[col.index] ?? "") : "";
      rosters.push({
        title: stage ? `${stage} · ${col.cell}` : col.cell,
        note,
        names,
      });
    });
  }
  return rosters;
}

const ISI_PUBLIC_COLUMNS = new Set([
  "место",
  "игрок",
  "статус",
  "боёв",
  "поражений",
  "счёт",
  "счет",
  "место в бою",
  "следующий",
]);

function narrowIsiRank(tables: KnopkiTable[]): KnopkiTable[] {
  return tables.flatMap((table) => {
    const keep = table.columns
      .map((column, index) => ({ column, index }))
      .filter((item) => {
        const label = clean(item.column);
        if (!label || /tbd/i.test(label) || label.startsWith("№")) return false;
        return ISI_PUBLIC_COLUMNS.has(label.toLowerCase());
      });
    if (keep.length < 2) return [];
    return [
      {
        title: table.title,
        columns: keep.map((item) => item.column),
        rows: table.rows.map((row) => keep.map((item) => row[item.index] ?? "")),
      },
    ];
  });
}

function parseIsiSchedule(rows: string[][]): KnopkiBout[] {
  const bouts: KnopkiBout[] = [];
  for (let r = 0; r < rows.length; r++) {
    const header = (rows[r] ?? []).map(clean);
    const boutCol = header.indexOf("Бой");
    const statusCol = header.indexOf("Статус");
    const roundCol = header.indexOf("Раунд");
    if (boutCol < 0 || statusCol < 0) continue;
    const playerCols: { name: number; score: number }[] = [];
    for (let c = 0; c < header.length; c++) {
      if (/^Игрок\s+\d+$/.test(header[c]) && header[c + 1] === "Счёт") {
        playerCols.push({ name: c, score: c + 1 });
      }
    }
    if (!playerCols.length) continue;

    for (let i = r + 1; i < rows.length; i++) {
      const line = (rows[i] ?? []).map(clean);
      if (line[boutCol] === "Бой" && line.includes("Игрок 1")) break;
      const id = line[boutCol] ?? "";
      if (!/^I\d+$/i.test(id)) continue;
      const players = playerCols
        .map((col) => ({ name: line[col.name] ?? "", score: line[col.score] ?? "" }))
        .filter((player) => isRealName(player.name));
      if (!players.length) continue;
      const round = roundCol >= 0 ? (line[roundCol] ?? "") : "";
      const label = !round ? id : /^(раунд|финал)/i.test(round) ? `${round} · ${id}` : `Раунд ${round} · ${id}`;
      bouts.push({ label, status: line[statusCol] ?? "", players });
    }
  }
  return bouts;
}

const COLOR_LABELS = new Set(["КР", "ЗЕ", "СИ", "БЕ", "ЖЕ", "Цвета", "СУММА"]);

function parseIsiProtocols(sheets: { name: string; rows: string[][] }[]): {
  tables: KnopkiTable[];
  bouts: KnopkiBout[];
} {
  const tables: KnopkiTable[] = [];
  for (const sheet of sheets) {
    const sumRow = sheet.rows.findIndex((row) => row.some((cell) => clean(cell).toUpperCase() === "СУММА"));
    if (sumRow < 0) continue;
    const names = [...(sheet.rows[sumRow - 1] ?? [])];
    const sums = sheet.rows[sumRow] ?? [];
    const players: { name: string; score: number; text: string }[] = [];
    for (let c = 0; c < Math.max(names.length, sums.length); c++) {
      const name = clean(names[c] ?? "");
      if (!isRealName(name) || COLOR_LABELS.has(name)) continue;
      const text = clean(sums[c] ?? "");
      const score = Number(text.replace(",", "."));
      if (!text || !Number.isFinite(score)) continue;
      players.push({ name, score, text });
    }
    if (!players.length) continue;
    players.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "ru"));
    let place = 0;
    let seen = 0;
    let previous = Number.NaN;
    const rows = players.map((player) => {
      seen += 1;
      if (player.score !== previous) place = seen;
      previous = player.score;
      return [String(place), player.name, player.text];
    });
    const code = sheet.rows.flat().map(clean).find((cell) => /^I\d+$/i.test(cell)) ?? sheet.name;
    tables.push({
      title: `Бой ${code}`,
      columns: ["Место", "Игрок", "Сумма"],
      rows,
    });
  }
  return { tables, bouts: [] };
}

function emptyGame(id: KnopkiGameId, title: string): KnopkiGame {
  return {
    id,
    title,
    sheetUrl: null,
    progress: [],
    tables: [],
    rosters: [],
    bouts: [],
    error: null,
  };
}

async function loadGame(file: { name: string; id: string } | undefined, spec: (typeof GAMES)[number]): Promise<KnopkiGame> {
  const game = emptyGame(spec.id, spec.title);
  if (!file) return game;
  game.sheetUrl = sheetUrl(file.id);
  try {
    const html = await fetchUrl(`https://docs.google.com/spreadsheets/d/${file.id}/htmlview`);
    const tabs = listSheetTabs(html);
    const byName = new Map(tabs.map((tab) => [tab.name, tab]));
    const rank = byName.get("RANK");
    const schedule = byName.get("SCHEDULE");
    const rankRows = rank ? await readSheet(file.id, rank.gid) : [];
    const scheduleRows = schedule ? await readSheet(file.id, schedule.gid) : [];
    game.progress = progressLines([...rankRows, ...scheduleRows]);
    game.tables = tablesFromGrid(rankRows);

    if (spec.id === "ek") game.bouts = parseEkBouts(scheduleRows);
    if (spec.id === "troika") {
      game.rosters = parseTroikaRosters(scheduleRows);
      game.bouts = parsePairBouts(scheduleRows);
    }
    if (spec.id === "sks") game.bouts = parseSpinnerBouts(scheduleRows);

    if (spec.id === "isi") {
      game.tables = narrowIsiRank(game.tables);
      game.bouts = parseIsiSchedule(scheduleRows);
    }

    if (spec.id === "isi" && !rank && !game.tables.length) {
      const protocols = tabs.filter((tab) => /^I\d+$/i.test(tab.name));
      const sheets = await Promise.all(
        protocols.map(async (tab) => ({ name: tab.name, rows: await readSheet(file.id, tab.gid) })),
      );
      const parsed = parseIsiProtocols(sheets);
      game.tables = parsed.tables;
    }
  } catch {
    game.error = "Не удалось прочитать таблицу";
  }
  return game;
}

let cache: { at: number; data: KnopkiResults } | null = null;

export async function loadKnopkiResults(): Promise<KnopkiResults> {
  const now = Date.now();
  if (cache && now - cache.at < 10_000) return cache.data;

  let files: { name: string; id: string }[] = [];
  try {
    files = listFolderFiles(await fetchUrl(FOLDER_URL));
  } catch {
    return {
      updatedAt: new Date().toISOString(),
      games: GAMES.map((spec) => ({
        ...emptyGame(spec.id, spec.title),
        error: "Не удалось прочитать папку с таблицами",
      })),
    };
  }

  const games = await Promise.all(
    GAMES.map((spec) => {
      const file = files.find((item) => spec.match(item.name.trim().toLowerCase()));
      return loadGame(file, spec);
    }),
  );
  const data: KnopkiResults = { updatedAt: new Date().toISOString(), games };
  cache = { at: Date.now(), data };
  return data;
}
