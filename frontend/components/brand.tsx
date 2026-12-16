export function Brand({ note }: { note?: string }) {
    return (
        <div className="flex items-center gap-3">
            <svg width="35" height="36" viewBox="0 0 36 36" aria-hidden="true">
                <path
                    fill="#adff57"
                    d="M0 32 8 4h8l8 14 4-14h8l-8 28h-8L12 18 8 32z"
                />
            </svg>
            <strong className="text-2xl font-black italic tracking-tight">
                NEXUS
            </strong>
            {note && (
                <span className="kicker border-l border-white/20 pl-3">
                    {note}
                </span>
            )}
        </div>
    );
}
