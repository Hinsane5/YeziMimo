"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const ACTIVE_STATUSES = new Set(["queued", "transcribing", "summarizing"]);

export function MeetingAutoRefresh({ status }: { status: string }) {
  const router = useRouter();

  useEffect(() => {
    if (!ACTIVE_STATUSES.has(status)) return;
    const timer = setInterval(() => {
      router.refresh();
    }, 3_000);
    return () => clearInterval(timer);
  }, [router, status]);

  return null;
}
