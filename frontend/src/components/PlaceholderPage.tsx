import Sidebar from "./Sidebar";

interface PlaceholderPageProps {
  title: string;
  breadcrumb: string;
}

/**
 * Used for sidebar destinations that exist in navigation but whose
 * module hasn't been built yet (Repacked Stock, Preparation Log,
 * Product, Team & Attendance, Clean-up Log — each is its own spec
 * section, built one at a time rather than all at once).
 */
export default function PlaceholderPage({ title, breadcrumb }: PlaceholderPageProps) {
  return (
    <div className="flex min-h-screen bg-parang-bg">
      <Sidebar />
      <main className="flex-1 min-w-0 px-10 py-8">
        <p className="text-xs tracking-wide text-parang-subtle uppercase mb-2 font-mono">
          {breadcrumb}
        </p>
        <h1 className="text-3xl font-bold text-parang-text mb-6">{title}</h1>
        <div className="bg-white rounded-xl border border-parang-outline/30 p-10 text-center">
          <p className="text-parang-subtle">This module hasn't been built yet.</p>
        </div>
      </main>
    </div>
  );
}
