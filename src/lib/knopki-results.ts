import { parseCsv } from "@/lib/google-sheets";

/** Public folder with the live workbooks: ЭК, ТР, СКС. ИСИ is pinned below. */
export const KNOPKI_FOLDER_ID = "10VofT_OguJm1WD4MbOqLwSeFlGNFwQ8e";

/** ISI workbook. Not taken from the folder, so an older copy cannot replace it. */
const ISI_FILE_ID = "1-M7ZfO0O4gqDkU181neQmUhn9OMgPBk81NpYXAF4BoA";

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
  /** Host, hall, or table from SCHEDULE. Empty when the sheet has no room. */
  hall: string;
  /** Round, group, or bracket heading. */
  round: string;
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

const HALL_HEADERS = new Set(["зал", "ведущий", "хост", "стол", "комната", "площадка"]);

/** Used only when the ЭК sheet names the host and not the room. */
const EK_VENUE_BY_HOST: Record<string, string> = {
  валерий: "Переговорка",
  александра: "Коворкинг",
  руслан: "Зал",
};

function hallColumn(header: string[]): number {
  return header.findIndex((cell) => {
    const label = clean(cell).toLowerCase();
    // «Площадка / ведущий» on the СКС schedule, or a plain «Зал» column.
    return HALL_HEADERS.has(label) || label.includes("площадк");
  });
}

function isVenue(value: string): boolean {
  const text = clean(value).toLowerCase();
  return /^(переговорка|коворкинг|зал|комната|холл|кабинет|площадка|аудитория|фойе)(?:\s+\d+)?$/.test(text);
}

/** «Валерий / Переговорка» or «Валерий/Переговорка» → «Имя / Площадка». */
function normalizeHallLabel(value: string): string {
  const text = clean(value);
  if (!text.includes("/")) return text;
  const parts = text.split(/\s*\/\s*/).map((part) => clean(part)).filter(Boolean);
  if (parts.length < 2) return text;
  return `${parts[0]} / ${parts.slice(1).join(" / ")}`;
}

function pairHostAndVenue(name: string, venue: string): string {
  const host = clean(name);
  const room = clean(venue);
  if (host.includes("/")) return normalizeHallLabel(host);
  if (host && room) return `${host} / ${room}`;
  return host || room;
}

/** Host above a bout column: a person, or «Имя / Площадка», not a status or seed. */
function isHostName(value: string): boolean {
  const text = clean(value);
  if (!isRealName(text) || text.length > 80 || isVenue(text)) return false;
  if (/^[ESTI]\d+$/i.test(text)) return false;
  if (/^(раунд|финал|тур|этап|группа|очки|бой|места|корзина|сыграно|ведущий)\b/i.test(text)) return false;
  if (/не начат|ожидан|ждём|ждем|из\s+\d+/i.test(text)) return false;
  return true;
}

/** Host or room cell. Status («Бой окончен») and team names are not halls. */
function isEkHallPiece(value: string): boolean {
  const text = clean(value);
  if (!text || /^E\d+$/.test(text)) return false;
  if (EK_VENUE_BY_HOST[text.toLowerCase()] || isVenue(text)) return true;
  if (!text.includes("/")) return false;
  const parts = text.split(/\s*\/\s*/).map((part) => clean(part)).filter(Boolean);
  if (parts.length < 2) return false;
  const venue = parts[1] ?? "";
  return isVenue(venue) || Boolean(EK_VENUE_BY_HOST[(parts[0] ?? "").toLowerCase()]);
}

/**
 * Cells closest to the bout row first.
 * Same cell «Имя / Площадка», or the name with the room on the next row.
 * Bare ЭК hosts fall back to the known rooms only when the sheet has no room.
 */
function ekHallFromCells(cells: string[]): string {
  const withSlash = cells.find((cell) => cell.includes("/") && isEkHallPiece(cell));
  if (withSlash) return normalizeHallLabel(withSlash);
  const venue = cells.find((cell) => isVenue(cell));
  const host = cells.find((cell) => EK_VENUE_BY_HOST[clean(cell).toLowerCase()]);
  if (host && venue) return pairHostAndVenue(host, venue);
  if (host) {
    const mapped = EK_VENUE_BY_HOST[clean(host).toLowerCase()];
    return mapped ? `${clean(host)} / ${mapped}` : clean(host);
  }
  return venue ? clean(venue) : "";
}

/** Nearest host/venue above this bout. Later rounds reuse the top-of-sheet hall. */
function ekHallAt(rows: string[][], boutRow: number, col: number): string {
  const cells: string[] = [];
  for (let i = boutRow - 1; i >= 0; i--) {
    const cell = clean(rows[i]?.[col] ?? "");
    if (!isEkHallPiece(cell)) continue;
    cells.push(cell);
    if (cell.includes("/") || cells.length === 2) break;
  }
  return ekHallFromCells(cells);
}

function hostAndTable(hostCell: string, underCell: string, table: string): string {
  const raw = clean(hostCell);
  if (!raw || raw.toLowerCase() === "ведущий") return table;
  let host = raw.includes("/") ? normalizeHallLabel(raw) : raw;
  if (!raw.includes("/") && isVenue(underCell)) host = `${host} / ${clean(underCell)}`;
  else if (!raw.includes("/") && !isHostName(raw)) return table;
  return [host, table].filter(Boolean).join(" · ");
}

function groupKey(label: string): string {
  const head = clean(label).split("/")[0] ?? "";
  return clean(head).replace(/^группа\s+/i, "");
}

/** Keep a bout once someone real is known, or once it has left the waiting list. */
function publishBout(bout: KnopkiBout): KnopkiBout | null {
  const named = bout.players.filter((player) => clean(player.name));
  const real = named.filter((player) => isRealName(player.name));
  if (!real.length && isWaiting(bout.status)) return null;
  if (real.length === 1 && !real[0].score) {
    const shared = named.find((player) => player.score)?.score ?? "";
    if (shared) real[0] = { name: real[0].name, score: shared };
  }
  return { ...bout, players: real };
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

/** CSV that keeps newlines inside quoted cells. The shared parser splits those rows. */
function parseQuotedCsv(text: string): string[][] {
  const raw = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quoted) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && raw[i + 1] === "\n") i += 1;
      row.push(cell);
      cell = "";
      if (row.some((item) => item.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    if (row.some((item) => item.trim())) rows.push(row);
  }
  return rows;
}

async function readQuotedSheet(fileId: string, gid: string): Promise<string[][]> {
  const csv = await fetchUrl(
    `https://docs.google.com/spreadsheets/d/${fileId}/export?format=csv&gid=${gid}`,
  );
  if (csv.slice(0, 200).toLowerCase().includes("<html")) {
    throw new Error(`Таблица ${fileId} не отдаёт CSV`);
  }
  return parseQuotedCsv(csv);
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
  const hallByCol = new Map<number, string>();
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const cols = row
      .map((cell, index) => ({ cell: clean(cell), index }))
      .filter((item) => item.index < 4 && /^E\d+$/.test(item.cell));
    if (cols.length < 2) continue;

    for (const col of cols) {
      const hall = ekHallAt(rows, r, col.index) || hallByCol.get(col.index) || "";
      if (hall) hallByCol.set(col.index, hall);
    }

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
      const bout = publishBout({
        label: col.cell,
        status,
        hall: hallByCol.get(col.index) ?? "",
        round,
        players,
      });
      if (bout) bouts.push(bout);
    }
  }
  return bouts;
}

/** «Ведущий» row plus «Группа A» under T1, T2, … — group name → «Юрий · T1». */
function troikaHalls(rows: string[][]): Map<string, string> {
  const hostRow = rows.findIndex((row) => clean(row[0]).toLowerCase() === "ведущий");
  const hosts = hostRow >= 0 ? (rows[hostRow] ?? []).map(clean) : [];
  const under = hostRow >= 0 ? (rows[hostRow + 1] ?? []).map(clean) : [];
  const halls = new Map<string, string>();
  for (let r = 0; r < rows.length; r++) {
    const row = (rows[r] ?? []).map(clean);
    if (row[0].toLowerCase() !== "группа") continue;
    const groups = row
      .map((cell, index) => ({ cell, index }))
      .filter((item) => item.index > 0 && /^группа\s+\S/i.test(item.cell));
    if (groups.length < 2) continue;
    let tables: string[] = [];
    for (let i = r - 1; i >= Math.max(0, r - 3); i--) {
      const prev = (rows[i] ?? []).map(clean);
      if (prev.some((cell) => /^T\d+$/i.test(cell))) {
        tables = prev;
        break;
      }
    }
    for (const group of groups) {
      const name = group.cell.replace(/^группа\s+/i, "").trim();
      const table = /^T\d+$/i.test(tables[group.index] ?? "") ? tables[group.index] : "";
      const hall = hostAndTable(hosts[group.index] ?? "", under[group.index] ?? "", table);
      if (name && hall) halls.set(name.toLowerCase(), hall);
    }
  }
  return halls;
}

function parsePairBouts(rows: string[][], halls: Map<string, string>): KnopkiBout[] {
  const bouts: KnopkiBout[] = [];
  for (let r = 0; r < rows.length; r++) {
    const header = (rows[r] ?? []).map(clean);
    const red = header.indexOf("Красные");
    const white = header.indexOf("Белые");
    const score = header.indexOf("Счёт");
    if (red < 0 || white < 0 || score < 0) continue;
    const statusCol = header.findIndex((cell) => cell === "Статус" || cell === "Победитель");
    const roomCol = hallColumn(header);
    const prev = (rows[r - 1] ?? []).map(clean);
    const sectionTable = prev.find((cell) => /^T\d+$/i.test(cell)) ?? "";
    const sectionRound =
      prev.find((cell) => cell && !/^T\d+$/i.test(cell) && !/^встречи$/i.test(cell)) ?? "";
    const places = header[0] === "Места";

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
      const label = line[0] ?? "";
      const key = groupKey(label);
      const mapped = key ? (halls.get(key.toLowerCase()) ?? "") : "";
      const explicit = roomCol >= 0 ? normalizeHallLabel(line[roomCol] ?? "") : "";
      const hall = explicit || mapped || (places ? sectionTable : "");
      const round = mapped ? `Группа ${key}` : places ? sectionRound || "Финал" : "";
      const bout = publishBout({
        label,
        status,
        hall,
        round,
        players: [
          ...(left ? [{ name: left, score: line[score] ?? "" }] : []),
          ...(right ? [{ name: right, score: "" }] : []),
        ],
      });
      if (bout) bouts.push(bout);
    }
  }
  return bouts;
}

function spinnerRound(header: string[], line: string[]): string {
  const tour = header.indexOf("Тур");
  if (tour >= 0 && line[tour]) return `Тур ${line[tour]}`;
  const places = header.indexOf("Места");
  if (places >= 0 && line[places]) return `Места ${line[places]}`;
  const round = header.indexOf("Раунд");
  if (round >= 0 && line[round]) {
    const text = line[round];
    return /^(раунд|финал|тур)/i.test(text) ? text : `Раунд ${text}`;
  }
  return "";
}

function parseSpinnerBouts(rows: string[][]): KnopkiBout[] {
  const bouts: KnopkiBout[] = [];
  for (let r = 0; r < rows.length; r++) {
    const header = (rows[r] ?? []).map(clean);
    if (!header.includes("Спиннер 1") || !header.includes("Статус")) continue;
    const statusCol = header.indexOf("Статус");
    const boutCol = header.indexOf("Бой");
    const roomCol = hallColumn(header);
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
      const players = nameCols.map((col) => ({
        name: line[col.index] ?? "",
        score: line[col.index + 1] ?? "",
      }));
      const bout = publishBout({
        label: id,
        status: line[statusCol] ?? "",
        hall: roomCol >= 0 ? normalizeHallLabel(line[roomCol] ?? "") : "",
        round: spinnerRound(header, line),
        players,
      });
      if (bout) bouts.push(bout);
    }
  }
  return bouts;
}

function parseTroikaRosters(rows: string[][], halls: Map<string, string>): KnopkiRoster[] {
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
      const key = col.cell.replace(/^группа\s+/i, "").trim().toLowerCase();
      const hall = halls.get(key) ?? "";
      const title = hall ? `${hall} · ${col.cell}` : stage ? `${stage} · ${col.cell}` : col.cell;
      rosters.push({ title, note, names });
    });
  }
  return rosters;
}

const RANK_COLUMNS: Record<KnopkiGameId, Set<string>> = {
  ek: new Set(["место", "команда", "бои", "боёв", "очки", "бонус", "итого"]),
  troika: new Set([
    "место",
    "команда",
    "и",
    "в",
    "н",
    "п",
    "забито",
    "проп.",
    "пропущено",
    "разн.",
    "разница",
    "очки",
  ]),
  sks: new Set([
    "место",
    "спиннер",
    "и",
    "в",
    "н",
    "п",
    "забито",
    "проп.",
    "пропущено",
    "разн.",
    "разница",
    "очки",
    "счёт",
    "счет",
    "бой",
  ]),
  isi: new Set([
    "место",
    "игрок",
    "статус",
    "боёв",
    "поражений",
    "счёт",
    "счет",
    "место в бою",
    "следующий",
  ]),
};

function narrowRank(id: KnopkiGameId, tables: KnopkiTable[]): KnopkiTable[] {
  const allow = RANK_COLUMNS[id];
  return tables.flatMap((table) => {
    const keep = table.columns
      .map((column, index) => ({ column, index }))
      .filter((item) => {
        const label = clean(item.column);
        if (!label || /tbd/i.test(label) || label.startsWith("№")) return false;
        return allow.has(label.toLowerCase());
      });
    if (!keep.some((item) => NAME_HEADERS.has(clean(item.column).toLowerCase()))) return [];
    return [
      {
        title: table.title,
        columns: keep.map((item) => item.column),
        rows: table.rows.map((row) => keep.map((item) => row[item.index] ?? "")),
      },
    ];
  });
}

function isIsiVenueHeader(cell: string): boolean {
  const text = clean(cell);
  if (!text.includes("/") || text.includes("·") || text.length > 48) return false;
  return !/раунд|финал|состав|ждём|ждем|бой/i.test(text);
}

function isiHallLabel(cell: string): string {
  const text = clean(cell).replace(/\s*\(\d+\)\s*$/, "");
  return text.includes("/") ? normalizeHallLabel(text) : text;
}

function parseIsiVenueDetail(detail: string): { round: string; status: string; players: KnopkiPlayer[] } {
  const lines = detail
    .replace(/\u00a0/g, " ")
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
  const head = (lines[0] ?? "").split("·").map((part) => part.trim());
  const players: KnopkiPlayer[] = [];
  for (const line of lines.slice(1)) {
    for (const name of line.split("/").map((part) => part.trim()).filter(Boolean)) {
      players.push({ name, score: "" });
    }
  }
  return { round: head[0] ?? "", status: head.slice(1).join(" · "), players };
}

function parseIsiVenues(rows: string[][]): KnopkiBout[] {
  let headerRow = -1;
  const halls = new Map<number, string>();
  for (let r = 0; r < rows.length; r++) {
    const found: { index: number; label: string }[] = [];
    (rows[r] ?? []).forEach((cell, index) => {
      if (isIsiVenueHeader(cell)) found.push({ index, label: isiHallLabel(cell) });
    });
    if (found.length >= 2) {
      headerRow = r;
      for (const item of found) halls.set(item.index, item.label);
      break;
    }
  }
  if (headerRow < 0) return [];

  const bouts: KnopkiBout[] = [];
  for (let r = headerRow + 1; r < rows.length; r++) {
    const line = rows[r] ?? [];
    const wave = clean(line[0] ?? "");
    for (const [col, hall] of halls) {
      const id = clean(line[col] ?? "");
      if (!/^I\d+$/i.test(id)) continue;
      const detail = parseIsiVenueDetail(line[col + 1] ?? "");
      const round = /^\d+$/.test(wave) && detail.round ? `Заход ${wave} · ${detail.round}` : detail.round;
      const bout = publishBout({
        label: id.toUpperCase(),
        status: detail.status,
        hall,
        round,
        players: detail.players,
      });
      if (bout) bouts.push(bout);
    }
  }
  return bouts;
}

function parseIsiSchedule(rows: string[][]): KnopkiBout[] {
  const bouts: KnopkiBout[] = [];
  for (let r = 0; r < rows.length; r++) {
    const header = (rows[r] ?? []).map(clean);
    const boutCol = header.indexOf("Бой");
    const statusCol = header.indexOf("Статус");
    const roundCol = header.indexOf("Раунд");
    if (boutCol < 0 || statusCol < 0) continue;
    const roomCol = hallColumn(header);
    const gridCol = header.indexOf("Сетка");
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
      const players = playerCols.map((col) => ({
        name: line[col.name] ?? "",
        score: line[col.score] ?? "",
      }));
      const roundNum = roundCol >= 0 ? (line[roundCol] ?? "") : "";
      const bracket = gridCol >= 0 ? (line[gridCol] ?? "") : "";
      const round = [
        !roundNum ? "" : /^(раунд|финал)/i.test(roundNum) ? roundNum : `Раунд ${roundNum}`,
        !bracket ? "" : /сетк/i.test(bracket) ? bracket : `${bracket} сетка`,
      ]
        .filter(Boolean)
        .join(" · ");
      const bout = publishBout({
        label: id,
        status: line[statusCol] ?? "",
        hall: roomCol >= 0 ? normalizeHallLabel(line[roomCol] ?? "") : "",
        round,
        players,
      });
      if (bout) bouts.push(bout);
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
    const isiVenues = spec.id === "isi" ? (byName.get("ПЛОЩАДКИ") ?? schedule) : undefined;
    const rankRows = rank ? await readSheet(file.id, rank.gid) : [];
    const scheduleRows = isiVenues
      ? await readQuotedSheet(file.id, isiVenues.gid)
      : schedule
        ? await readSheet(file.id, schedule.gid)
        : [];
    game.progress = progressLines([...rankRows, ...scheduleRows]);
    game.tables = narrowRank(spec.id, tablesFromGrid(rankRows));

    if (spec.id === "ek") game.bouts = parseEkBouts(scheduleRows);
    if (spec.id === "troika") {
      const halls = troikaHalls(scheduleRows);
      game.rosters = parseTroikaRosters(scheduleRows, halls);
      game.bouts = parsePairBouts(scheduleRows, halls);
    }
    if (spec.id === "sks") game.bouts = parseSpinnerBouts(scheduleRows);
    if (spec.id === "isi") {
      const venues = parseIsiVenues(scheduleRows);
      game.bouts = venues.length ? venues : parseIsiSchedule(scheduleRows);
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
      const file =
        spec.id === "isi"
          ? { name: "ИСИ", id: ISI_FILE_ID }
          : files.find((item) => spec.match(item.name.trim().toLowerCase()));
      return loadGame(file, spec);
    }),
  );
  const data: KnopkiResults = { updatedAt: new Date().toISOString(), games };
  cache = { at: Date.now(), data };
  return data;
}
