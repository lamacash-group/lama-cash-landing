"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { normalizeRefCode, removeRefParamFromSearch } from "@/lib/referral/referral";

export function ReferralTracker() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  useEffect(() => {
    const rawRef = searchParams.get("ref");
    if (!rawRef) return;

    const refCode = normalizeRefCode(rawRef);
    const landingPath = `${pathname}${window.location.search || ""}`;

    if (refCode) {
      try {
        const storageKey = `lama_ref_tracked_${refCode}`;
        if (!sessionStorage.getItem(storageKey)) {
          sessionStorage.setItem(storageKey, "1");

          fetch("/api/referral/track", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              refCode,
              landingPath,
            }),
          }).catch(() => {
            // Silently swallow errors
          });
        }
      } catch {
        // Silently ignore storage or tracking failures
      }
    }

    // Чистим только параметр ref, сохраняя все остальные параметры (валюты, города, суммы и т.д.)
    const cleanedSearch = removeRefParamFromSearch(searchParams);
    const newUrl = `${pathname}${cleanedSearch}${window.location.hash || ""}`;

    // replaceState мягко обновляет адресную строку без лишних перезагрузок и лишней записи в историю
    window.history.replaceState(null, "", newUrl);
  }, [searchParams, pathname, router]);

  return null;
}
