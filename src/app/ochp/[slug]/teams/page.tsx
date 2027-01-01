import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  OCHP_REGISTRATION_YEAR,
  ochpYearHref,
  parseKnownOchpYearSlug,
} from "@/lib/ochp-seasons";
import { OchpSecretClient } from "@/app/ochp-secret/OchpSecretClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (parseKnownOchpYearSlug(slug) !== OCHP_REGISTRATION_YEAR) return {};
  return {
    title: "Участники турнира",
    description: "Список заявившихся команд Открытого чемпионата Польши 2027.",
  };
}

export default async function OchpTeamsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (parseKnownOchpYearSlug(slug) !== OCHP_REGISTRATION_YEAR) notFound();

  return (
    <div id="page-ochp-teams" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <Link
        href={ochpYearHref(OCHP_REGISTRATION_YEAR)}
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Назад к ОЧП
      </Link>
      <div id="page-ochp-teams-header" className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Участники турнира</h1>
        <Image
          src="/ochp-logo.png"
          alt=""
          width={56}
          height={70}
          className="hidden shrink-0 sm:block"
        />
      </div>
      <OchpSecretClient />
    </div>
  );
}
