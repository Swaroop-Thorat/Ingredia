import { ScanLine, Users } from 'lucide-react'

export function HomeView({ onScan, onFamily, isGuest = true }) {
  return (
    <section className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-2xl flex-col items-center justify-between px-4 py-6 text-center">
      <div aria-hidden="true" className="h-2" />

      <div className="flex w-full flex-col items-center pb-4">
        <div className="mb-6 flex h-32 w-32 items-center justify-center rounded-3xl bg-[#F0FDF4]">
          <svg
            width="84"
            height="84"
            viewBox="0 0 84 84"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Four green scan-frame corners */}
            <path d="M10 22V12C10 10.8954 10.8954 10 12 10H22" stroke="#166534" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M62 10H72C73.1046 10 74 10.8954 74 12V22" stroke="#166534" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M74 62V72C74 73.1046 73.1046 74 72 74H62" stroke="#166534" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M22 74H12C10.8954 74 10 73.1046 10 72V62" stroke="#166534" strokeWidth="2.5" strokeLinecap="round" />
            {/* Simple product package */}
            <rect x="26" y="20" width="32" height="44" rx="4" stroke="#166534" strokeWidth="2" />
            <path d="M34 20V16C34 14.8954 34.8954 14 36 14H48C49.1046 14 50 14.8954 50 16V20" stroke="#166534" strokeWidth="2" />
            <line x1="33" y1="34" x2="51" y2="34" stroke="#166534" strokeWidth="2" strokeLinecap="round" />
            <line x1="33" y1="42" x2="47" y2="42" stroke="#166534" strokeWidth="2" strokeLinecap="round" />
            <line x1="33" y1="50" x2="43" y2="50" stroke="#166534" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>

        <h1 className="text-[32px] leading-tight font-bold tracking-tight text-[#111827] md:text-[48px]">
          Know what you use.
        </h1>
        <p className="mt-3 max-w-[420px] text-base leading-relaxed text-balance text-[#4B5563] md:text-[18px]">
          Understand every ingredient in the products you consume or apply.
        </p>

        <div className="mt-8 flex w-full flex-col items-center gap-3 sm:w-[340px]">
          <button
            type="button"
            onClick={onScan}
            className="flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-control bg-primary px-5 text-base font-semibold text-white hover:bg-[#14532d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ScanLine size={18} aria-hidden="true" />
            <span>Scan product</span>
          </button>

          <button
            type="button"
            onClick={onFamily}
            className="flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-control border border-[#D1D5DB] bg-page px-5 text-base font-medium text-ink hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Users size={18} aria-hidden="true" />
            <span>Family members</span>
          </button>
        </div>

        {isGuest ? (
          <p className="mt-4 text-[14px] text-muted">
            No sign-in needed to scan.
          </p>
        ) : null}
      </div>

      <p className="text-xs text-muted">Powered by Gemma 4</p>
    </section>
  )
}
