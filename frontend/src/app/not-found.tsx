import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="font-mono text-sm text-fg-muted">404</div>
      <h1 className="mt-2 text-3xl">This page doesn&apos;t exist</h1>
      <p className="mt-3 max-w-md text-fg-muted">The link may be old or mistyped. Everything CrossMap does starts from the home page.</p>
      <Link href="/" className={buttonVariants({ className: "mt-6" })}>
        Back to the home page
      </Link>
    </div>
  );
}
