export function Brand({ note }: { note?: string }) {
    return (
        <div className="flex items-center gap-3">
            <svg width="35" height="36" viewBox="0 0 36 36" aria-hidden="true">
                <path
                    fill="#adff57"
                    d="M0 4h36v8L16 24h20v8H0v-8l20-12H0z"
                />
            </svg>
            <strong className="text-2xl font-black italic tracking-tight">
                HELCUZ
            </strong>
            {note && (
                <span className="kicker border-l border-line pl-3">
                    {note}
                </span>
            )}
        </div>
    );
}
