import type { Metadata } from "next";
import { Atkinson_Hyperlegible, Source_Serif_4 } from "next/font/google";
import "./globals.css";

const atkinson = Atkinson_Hyperlegible({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-ui",
  display: "swap",
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-document",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SamePage — Same lesson, every kid.",
  description: "Dignified, teacher-reviewed worksheet differentiation.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${atkinson.variable} ${sourceSerif.variable}`}>{children}</body>
    </html>
  );
}
