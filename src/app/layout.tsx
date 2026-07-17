import type { Metadata } from "next";
import "@fontsource/atkinson-hyperlegible/latin-400.css";
import "@fontsource/atkinson-hyperlegible/latin-700.css";
import "@fontsource/source-serif-4/latin-400.css";
import "@fontsource/source-serif-4/latin-600.css";
import "./globals.css";
import { SamePageStoreProvider } from "@/store/samepage-store";

export const metadata: Metadata = {
  title: "SamePage — Same lesson, every kid.",
  description: "Dignified, teacher-reviewed worksheet differentiation.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body><SamePageStoreProvider>{children}</SamePageStoreProvider></body>
    </html>
  );
}
