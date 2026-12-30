import type { Metadata } from "next";
import { OchpSecretClient } from "./OchpSecretClient";

export const metadata: Metadata = {
  title: "ОЧП 2027 — внутренний список",
  robots: { index: false, follow: false },
};

export default function OchpSecretPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">ОЧП 2027</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Внутренний список заявившихся команд с квотами.
        </p>
      </header>
      <OchpSecretClient />
    </div>
  );
}
