import Link from "next/link";
import type { Metadata } from "next";
import { SITE_NAME, SITE_DOMAIN } from "@/lib/constants";

export const metadata: Metadata = {
  title: `Support - ${SITE_NAME}`,
  description: `Get support and contact ${SITE_NAME}.`,
  alternates: {
    canonical: "/support",
  },
};

export default function SupportPage() {
  return (
    <div className="container mx-auto px-4 py-12 max-w-3xl">
      <h1 className="text-3xl font-black mb-6">Support</h1>
      <div className="space-y-6 text-muted-foreground">
        <p className="text-sm leading-relaxed">
          Questions, bug reports, copyright or privacy requests — email us and we will get back to you.
        </p>
        <div className="rounded-xl border border-border/60 bg-card p-6">
          <a
            href={`mailto:support@${SITE_DOMAIN}`}
            className="inline-flex min-h-9 items-center text-base font-bold text-primary underline underline-offset-4"
          >
            support@{SITE_DOMAIN}
          </a>
        </div>
        <p className="text-sm leading-relaxed">
          Want to submit a game? Use{" "}
          <Link href="/submit-game" className="font-bold text-primary hover:underline">
            Submit a Game
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
