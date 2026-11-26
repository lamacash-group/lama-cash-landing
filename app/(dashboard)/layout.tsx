import type { Metadata } from "next";
import { Rubik } from "next/font/google";
import "@/app/globals.css";
import { Toaster } from "@/components/ui/sonner";

const rubik = Rubik({
  variable: "--font-rubik",
  subsets: ["latin", "cyrillic"],
});

export const metadata: Metadata = {
  title: "Manager CRM | LAMA CASH",
  description: "Internal Exchange Manager Portal",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DashboardRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // suppressHydrationWarning: расширения браузера (LanguageTool, Grammarly...) дописывают атрибуты в <html>.
    <html lang="en" className={`dark ${rubik.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full bg-neutral-950 text-neutral-100 font-rubik flex flex-col">
        {children}
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
