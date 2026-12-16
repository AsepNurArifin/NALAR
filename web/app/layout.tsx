import type { Metadata, Viewport } from "next";

import "@fontsource-variable/newsreader";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  title: {
    default: "Nalar — ruang berpikir di laptopmu",
    template: "%s · Nalar",
  },
  description:
    "Nalar adalah ruang berpikir di browser yang terhubung ke OpenCode di laptopmu. Bertanya, baca dokumen, olah data, dan buat web atau script dengan model gratis.",
  applicationName: "Nalar",
  authors: [{ name: "Nalar" }],
};

export const viewport: Viewport = {
  themeColor: "#f4efe3",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body className="min-h-dvh bg-paper text-ink antialiased">{children}</body>
    </html>
  );
}
