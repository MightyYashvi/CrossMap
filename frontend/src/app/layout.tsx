import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Nav } from "@/components/nav";
import { API_URL } from "@/lib/config";

// Fonts: one variable Inter file for all text and headings (every weight in one download), and a single,
// non-preloaded mono weight for rule codes.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: "variable",
});

const mono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: "400",
  preload: false, // only small codes use it; the fallback mono is fine for the first paint
});

export const metadata: Metadata = {
  title: "CrossMap: map once, comply many",
  description: "Turn rulebooks into a checkable table of rules and cross-document matches.",
};

// Dark is the default look: tell the browser before any CSS loads, so the first frame isn't white.
// Light and "match my device" are CSS classes (src/styles/themes.css).
export const viewport: Viewport = { colorScheme: "dark", themeColor: "#0a0b0e" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${mono.variable} h-full antialiased`}
    >
      <head>
        {/* Every page's data comes from the API on another origin. Open that connection (DNS, TCP, TLS)
            now, while the JS downloads, instead of after hydration when the first fetch fires. */}
        <link rel="preconnect" href={API_URL} crossOrigin="anonymous" />
        <link rel="dns-prefetch" href={API_URL} />
      </head>
      <body className="min-h-full font-sans">
        <Nav />
        <div className="flex min-h-screen flex-col lg:pl-60">
          <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12 lg:px-12">{children}</main>
          <footer className="border-t">
            <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-6 py-6 text-xs text-fg-muted lg:px-12">
              <span>CrossMap: every match points back to the original text. Check it before relying on it.</span>
              <span>GECA standards · Singapore PDPA · India DPDP Act</span>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
