import { z } from "zod";

export const requestIdSchema = z.string().trim().min(1).max(64);
export const rejectionReasonSchema = z.string().trim().min(3).max(1000);
export const overrideReasonSchema = z.string().trim().min(3).max(1000);
export const requestNotesSchema = z.object({
  walletAddress: z.string().trim().max(256).optional().or(z.literal("")),
  walletAsset: z.string().trim().max(32).optional().or(z.literal("")),
  walletNetwork: z.string().trim().max(32).optional().or(z.literal("")),
  comment: z.string().trim().max(2000).optional().or(z.literal("")),
  managerNotes: z.string().trim().max(4000).optional().or(z.literal("")),
});
export const thresholdSchema = z.number().finite().min(0).max(100);
export const createUserSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128),
});
