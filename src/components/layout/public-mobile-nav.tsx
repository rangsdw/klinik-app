"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { Brand } from "@/components/layout/brand";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

type NavItem = { href: string; label: string };

/** Menu drawer untuk viewport mobile/tablet pada halaman publik. */
export function PublicMobileNav({
  clinicName,
  links,
  dashboardHref,
}: {
  clinicName: string;
  links: readonly NavItem[];
  dashboardHref: string | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-label="Buka menu navigasi"
        >
          <Menu aria-hidden="true" className="size-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-72 p-0">
        <SheetHeader className="border-line h-[72px] justify-center border-b px-5">
          <SheetTitle asChild>
            <div>
              <Brand name={clinicName} href="/" />
            </div>
          </SheetTitle>
        </SheetHeader>
        <nav aria-label="Menu publik mobile" className="flex flex-col gap-1 p-4">
          {links.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="text-ink-soft hover:bg-primary-50 hover:text-primary-800 flex h-11 items-center rounded-lg px-3 text-base font-medium transition-colors"
            >
              {item.label}
            </Link>
          ))}
          <div className="border-line mt-4 flex flex-col gap-2 border-t pt-4">
            {dashboardHref ? (
              <Button asChild className="w-full" onClick={() => setOpen(false)}>
                <Link href={dashboardHref}>Ke Dashboard</Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="outline" className="w-full" onClick={() => setOpen(false)}>
                  <Link href="/masuk">Masuk</Link>
                </Button>
                <Button asChild className="w-full" onClick={() => setOpen(false)}>
                  <Link href="/daftar">Daftar sekarang</Link>
                </Button>
              </>
            )}
          </div>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
