import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CalendarDays, ExternalLink, Trophy } from "lucide-react";
import { loadKnopkiResults } from "@/lib/knopki-results";
import { KnopkiBoard } from "./KnopkiBoard";

const TELEGRAM_URL = "https://t.me/knopki_pl";
const RULES_URL =
  "https://docs.google.com/document/d/17cKmC3JJUhOKZnRPwWHPUG410pAnxEkONafOrSNmgd8/edit";
const SCHEMES_URL =
  "https://docs.google.com/document/d/1v0yJrntRvULJSV297bzIh-M0vRkLKfAJsroU-4MLT9Q/edit";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Чемпионат Польши по кнопочным играм",
  description:
    "Эрудит-квартет, Тройки, Спина к спине и ИСИ. 12–13 декабря 2026, Варшава.",
};

const LINKS = [
  { href: TELEGRAM_URL, title: "Telegram", note: "Канал турнира" },
  { href: RULES_URL, title: "Регламент", note: "Как проходит чемпионат" },
  { href: SCHEMES_URL, title: "Правила и схемы", note: "Очки, сетки и тай-брейки" },
];

export default async function KnopkiPage() {
  const results = await loadKnopkiResults();

  return (
    <div id="page-knopki" className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <Link
        href="/others"
        className="mb-6 inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-accent"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Другие турниры
      </Link>

      <div id="page-knopki-header" className="mb-8">
        <div className="mb-3 inline-flex items-center gap-1.5 rounded-md border border-sky-100 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
          <Trophy className="h-3.5 w-3.5" />
          Чемпионат
        </div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Чемпионат Польши по кнопочным играм
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Эрудит-квартет, Тройки, Спина к спине и ИСИ.
        </p>
      </div>

      <div id="page-knopki-meta" className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-3">
            <CalendarDays className="h-4 w-4 text-muted" />
            <div>
              <p className="text-xs text-muted">Даты</p>
              <p className="text-sm font-bold">12–13 декабря 2026</p>
              <p className="mt-0.5 text-xs text-muted">Варшава</p>
            </div>
          </div>
        </div>
        {LINKS.map((link) => (
          <a
            key={link.href}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-xl border border-border bg-surface p-5 transition-colors hover:border-sky-200 hover:bg-sky-50/40"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold leading-snug">{link.title}</p>
              <p className="mt-0.5 text-xs text-muted">{link.note}</p>
            </div>
            <ExternalLink className="h-4 w-4 shrink-0 text-muted" />
          </a>
        ))}
      </div>

      <KnopkiBoard initial={results} />
    </div>
  );
}
