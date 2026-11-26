import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { db } from "@/lib/db";
import { normalizeRefCode } from "@/lib/referral/referral";

export const runtime = "nodejs";

const trackPayloadSchema = z.object({
  refCode: z.string().min(1).max(100),
  landingPath: z.string().min(1).max(2000),
});

export async function POST(request: Request) {
  try {
    const json = await request.json();
    const parsed = trackPayloadSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ tracked: false, error: "Invalid payload" }, { status: 400 });
    }

    const { refCode, landingPath } = parsed.data;
    const normalizedCode = normalizeRefCode(refCode);
    if (!normalizedCode) {
      return NextResponse.json({ tracked: false });
    }

    const partner = await db.partner.findFirst({
      where: { code: normalizedCode, isActive: true },
      select: { id: true },
    });

    if (!partner) {
      return NextResponse.json({ tracked: false });
    }

    // IP extraction and hashing
    const xForwardedFor = request.headers.get("x-forwarded-for");
    const xRealIp = request.headers.get("x-real-ip");
    const rawIp = xForwardedFor ? xForwardedFor.split(",")[0].trim() : xRealIp?.trim() || null;

    const salt = process.env.AUTH_SECRET || "lama_referral_salt";
    const ipHash = rawIp
      ? crypto.createHash("sha256").update(`${rawIp}:${salt}`).digest("hex")
      : null;

    const userAgent = request.headers.get("user-agent")?.slice(0, 500) || null;

    // Deduplication: 15 minutes window for same partnerId and ipHash
    if (ipHash) {
      const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000);
      const existingClick = await db.referralClick.findFirst({
        where: {
          partnerId: partner.id,
          ipHash,
          createdAt: { gte: fifteenMinutesAgo },
        },
        select: { id: true },
      });

      if (existingClick) {
        return NextResponse.json({ tracked: false, deduplicated: true });
      }
    }

    await db.referralClick.create({
      data: {
        partnerId: partner.id,
        refCode: normalizedCode,
        landingPath,
        ipHash,
        userAgent,
      },
    });

    return NextResponse.json({ tracked: true });
  } catch (error) {
    console.error("Referral track failed:", error);
    return NextResponse.json({ tracked: false }, { status: 200 });
  }
}
