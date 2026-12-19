import Link from "next/link";
import { requireStaff } from "@/lib/auth";

// Private areas are kept out of search engines.
export const metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireStaff();
  return (
    <main className="wide" lang="en">
      <nav className="row" aria-label="Admin" style={{ marginBottom: 14 }}>
        <Link className="button small" href="/admin">
          Content library
        </Link>
        <Link className="button small" href="/admin/import">
          Import
        </Link>
        <Link className="button small" href="/admin/content/new">
          Write a lesson
        </Link>
        <Link className="button small" href="/admin/draft">
          Draft with AI
        </Link>
        <Link className="button small" href="/admin/requests">
          Requests
        </Link>
        <Link className="button small" href="/admin/topics">
          Topics
        </Link>
        <Link className="button small" href="/admin/pictures">
          Pictures
        </Link>
        <Link className="button small" href="/admin/articles">
          Articles
        </Link>
        <Link className="button small" href="/admin/klank">
          Klankavontuur
        </Link>
        <Link className="button small" href="/admin/families">
          Families
        </Link>
        <Link className="button small" href="/admin/settings">
          Settings
        </Link>
      </nav>
      {children}
    </main>
  );
}
