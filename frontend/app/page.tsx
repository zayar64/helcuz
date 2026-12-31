import type { Metadata } from "next";
import { publicApi, readable, type EventInfo } from "./api";
import { Brand } from "../components/brand";
import { Refresh } from "../components/refresh";

export const metadata: Metadata = {
    title: "Helcuz · MLBB Tournaments",
    description: "Browse the MLBB tournaments published by Helcuz organizers."
};

const labels: Record<EventInfo["status"], string> = {
    draft: "Draft",
    live: "Live",
    completed: "Finished",
    cancelled: "Cancelled"
};

/** A "YYYY-MM-DD" kickoff is a calendar day, not a UTC instant: parse it as local. */
const clock = (iso: string | null) => {
    if (!iso) return null;
    const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    const date = plain
        ? new Date(Number(plain[1]), Number(plain[2]) - 1, Number(plain[3]))
        : new Date(iso);
    return Number.isNaN(date.getTime())
        ? null
        : date.toLocaleDateString(undefined, { dateStyle: "medium" });
};

function Card({ event }: { event: EventInfo }) {
    const start = clock(event.scheduled_start);
    return (
        <a
            href={`/tournaments/${event.slug}`}
            className="panel relative block overflow-hidden p-5 transition-colors hover:border-primary/60"
        >
            {event.banner && (
                <img
                    src={event.banner}
                    alt=""
                    aria-hidden
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25"
                />
            )}
            <div className="relative">
                <p className="kicker">
                    {labels[event.status] ?? event.status} · {event.team_count}{" "}
                    {event.team_count === 1 ? "team" : "teams"}
                </p>
                <h2 className="display my-3 [overflow-wrap:anywhere] text-2xl sm:text-3xl">
                    {event.name}
                </h2>
                <p className="text-sm text-muted">
                    {start
                        ? (event.status === "live" ? "Started " : "Starts ") +
                          start
                        : "Schedule to be announced"}
                </p>
                <p className="mt-4 text-sm font-semibold text-primary">
                    View bracket →
                </p>
            </div>
        </a>
    );
}

export default async function Page() {
    // Public reads only: no organizer session, so drafts never reach this page.
    let events: EventInfo[] = [];
    let error: unknown = null;
    try {
        events = await publicApi<EventInfo[]>("public/tournaments/");
    } catch (e) {
        error = e;
    }
    const live = events.filter(event => event.status === "live");
    const done = events
        .filter(event => event.status === "completed")
        .sort((a, b) =>
            String(b.started_at ?? "").localeCompare(
                String(a.started_at ?? "")
            )
        )
        .slice(0, 6);

    return (
        <>
            <header className="border-b border-line bg-surface">
                <div className="wrap flex items-center justify-between gap-3 py-5">
                    <a href="/" aria-label="Home">
                        <Brand />
                    </a>
                </div>
            </header>
            <main className="wrap py-7">
                <Refresh seconds={60} />
                <h1 className="display text-3xl sm:text-4xl">
                    ongoing tournaments
                </h1>

                {error ? (
                    <p role="alert" className="error my-6">
                        {readable(error)}
                    </p>
                ) : live.length === 0 && done.length === 0 ? (
                    <p className="panel muted my-6 p-8 text-center">
                        No active tournaments right now. Check back soon.
                    </p>
                ) : (
                    <>
                        {live.length > 0 ? (
                            <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                                {live.map(event => (
                                    <Card key={event.id} event={event} />
                                ))}
                            </div>
                        ) : (
                            <p className="panel muted my-6 p-8 text-center">
                                Nothing is running right now. The next event
                                shows up here when it goes live.
                            </p>
                        )}
                        {done.length > 0 && (
                            <>
                                <h2 className="display mt-10 text-2xl sm:text-3xl">
                                    finished
                                </h2>
                                <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                                    {done.map(event => (
                                        <Card key={event.id} event={event} />
                                    ))}
                                </div>
                            </>
                        )}
                    </>
                )}
            </main>
        </>
    );
}
