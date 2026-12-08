/** Route-level skeleton: keeps the shell from jumping while the DB query runs. */
export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-[1280px] animate-pulse px-4 pt-6">
      <div className="h-4 w-40 rounded bg-base-300" />
      <div className="mt-3 h-3 w-72 rounded bg-base-300/70" />
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-[74px] rounded-lg border border-base-300 bg-base-200" />
        ))}
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="h-[220px] rounded-lg border border-base-300 bg-base-200" />
        <div className="h-[220px] rounded-lg border border-base-300 bg-base-200" />
      </div>
    </main>
  );
}
