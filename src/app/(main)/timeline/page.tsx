"use client";

import Link from "next/link";
import { ArrowLeft, Home } from "lucide-react";

import { LiveTimeline } from "@/components/LiveTimeline";
import { Button } from "@/components/ui/button";

export default function TimelinePage() {
  return (
    <div className="min-h-screen bg-background p-4 sm:p-6">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Link
              href="/home"
              className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
            >
              <Home className="h-4 w-4" />
              Inicio
            </Link>
            <span className="text-border">/</span>
            <span className="font-semibold text-foreground">Timeline</span>
          </div>
          <Link href="/home" passHref>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 border-indigo-200 text-indigo-700 hover:bg-indigo-500/15 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
            >
              <ArrowLeft className="h-4 w-4" />
              Volver al menú
            </Button>
          </Link>
        </div>

        <LiveTimeline />
      </div>
    </div>
  );
}
