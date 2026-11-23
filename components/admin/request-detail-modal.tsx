"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Kept as a compatibility entry point for older imports; details now use a dedicated route. */
export function RequestDetailModal({ request }: { request: { id: string } }) {
  return <Button asChild variant="outline" size="sm"><Link href={`/admin/requests/${request.id}`}>Детали</Link></Button>;
}
