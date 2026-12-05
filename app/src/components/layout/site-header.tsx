import Link from "next/link";
import { copy } from "@/content/copy";
import { routes } from "@/lib/routes";
import { Door } from "../ui/icons";
import { Nav } from "./nav";

export function SiteHeader() {
  return (
    <header className="border-b border-hairline">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-6">
        <Link href={routes.home} className="flex shrink-0 items-center gap-2.5 font-display text-body tracking-widest uppercase">
          <Door className="size-5 text-accent" />
          {copy.site.name}
        </Link>
        <Nav />
        <span className="ml-auto hidden shrink-0 items-center gap-2 rounded-full border border-hairline-strong px-3 py-1 font-mono text-caption text-ink-2 lg:flex">
          <span aria-hidden className="size-1.5 rounded-full bg-pass" /> {copy.site.network}
        </span>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return <footer className="eyebrow mx-auto max-w-6xl px-6 pb-10">{copy.site.footer}</footer>;
}

/** The page frame every route renders inside. */
export function PageFrame({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto max-w-6xl space-y-10 px-6 py-10">{children}</main>;
}
