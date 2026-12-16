import { cookies } from "next/headers";
import {
    api,
    ApiError,
    readable,
    session,
    type Account,
    type Entry,
    type Match,
    type Row
} from "../api";
import { login, logout } from "../actions";
import { Dashboard } from "../../components/workspace";
import { Brand } from "../../components/brand";
import { Catalog, type Player, type Team } from "../../components/catalog";

function SignIn({ error }: { error?: string }) {
    return (
        <main className="grid min-h-dvh place-items-center p-5">
            <section className="panel grid w-full max-w-4xl overflow-hidden md:grid-cols-2">
                <div className="hero flex min-h-52 flex-col justify-between p-7 md:min-h-[490px] md:p-10">
                    <Brand />
                    <div>
                        <p className="kicker">Tournament management</p>
                        <h1 className="display mt-3 text-4xl md:text-5xl">
                            Organizer
                            <br />
                            workspace
                        </h1>
                    </div>
                </div>
                <form
                    action={login}
                    className="grid content-center gap-5 p-7 md:p-10"
                >
                    <h2 className="text-2xl font-bold">Sign in</h2>
                    <p className="muted">Use your Django organizer account.</p>
                    {error && (
                        <p role="alert" className="error">
                            {error}
                        </p>
                    )}
                    <label>
                        Username
                        <input
                            required
                            name="username"
                            autoComplete="username"
                        />
                    </label>
                    <label>
                        Password
                        <input
                            required
                            type="password"
                            name="password"
                            autoComplete="current-password"
                        />
                    </label>
                    <button className="primary">Sign in →</button>
                </form>
            </section>
        </main>
    );
}

function Shell({
    account,
    children
}: {
    account: string;
    children: React.ReactNode;
}) {
    return (
        <>
            <header className="border-b border-white/10 bg-[#0c1020]">
                <div className="wrap flex items-center justify-between gap-3 py-5">
                    <a href="/admin" aria-label="Dashboard">
                        <Brand />
                    </a>
                    <form action={logout} className="flex items-center gap-5">
                        <span className="hidden sm:inline">{account}</span>
                        <button className="secondary">Sign out</button>
                    </form>
                </div>
            </header>
            <main className="wrap py-7">{children}</main>
        </>
    );
}

export default async function Page({
    searchParams
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const params = await searchParams;
    const error = typeof params.error === "string" ? params.error : undefined;
    if (!(await cookies()).has(session)) return <SignIn error={error} />;
    const view =
        params.view === "players"
            ? "players"
            : params.view === "teams"
              ? "teams"
              : null;
    let account: Account = { username: "", events: [] };
    let teams: Team[] = [];
    let players: Player[] = [];
    let bundle: { entries: Entry[]; matches: Match[]; rows: Row[] } = {
        entries: [],
        matches: [],
        rows: []
    };
    try {
        [account, teams, players] = await Promise.all([
            api<Account>("tournaments/mine/"),
            api<Team[]>("teams/"),
            api<Player[]>("players/")
        ]);
        const selected =
            account.events.find(e => e.id === Number(params.event)) ??
            account.events[0];
        if (selected) {
            const base = "tournaments/" + selected.id + "/";
            const [entries, matches, rows] = await Promise.all([
                api<Entry[]>(base + "teams/"),
                api<Match[]>(base + "matches/"),
                api<Row[]>(base + "standings/")
            ]);
            // Only send roster display fields to the browser.
            bundle = {
                matches,
                rows,
                entries: entries.map(
                    ({ id, team_id, name, logo, seed, group, players }) => ({
                        id,
                        team_id,
                        name,
                        logo,
                        seed,
                        group,
                        players: players.map(
                            ({ player_id, ign, substitute }) => ({
                                player_id,
                                ign,
                                substitute
                            })
                        )
                    })
                )
            };
        }
    } catch (e) {
        if (e instanceof ApiError && e.status === 401)
            return <SignIn error="Please sign in again." />;
        return (
            <main className="mx-auto max-w-lg p-8">
                <Brand />
                <p role="alert" className="error my-6">
                    {readable(e)}
                </p>
                <form action={logout} className="flex gap-4">
                    <a className="primary" href="/admin">
                        Retry
                    </a>
                    <button>Sign out</button>
                </form>
            </main>
        );
    }
    const notice = error ? (
        <div role="alert" className="error mb-4">
            {error}
        </div>
    ) : params.saved ? (
        <p role="status" className="mb-4 text-lime-300">
            Changes saved.
        </p>
    ) : null;
    if (view)
        return (
            <Shell account={account.username}>
                {notice}
                <Catalog kind={view} teams={teams} players={players} />
            </Shell>
        );
    const event =
        account.events.find(e => e.id === Number(params.event)) ??
        account.events[0];
    return (
            <Shell account={account.username}>
                {notice}
                <Dashboard
                    key={[
                        event?.id,
                        event?.status,
                        params.tab,
                        bundle.matches.filter(m => m.winner).length,
                        error
                    ].join("-")}
                    events={account.events}
                    event={event}
                    tab={String(params.tab || "")}
                    teams={teams}
                    players={players}
                    {...bundle}
                />
            </Shell>
    );
}
