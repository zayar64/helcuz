"use client";

import { rule } from "../app/actions";
import type { Entry, Stage } from "../app/api";

const grouped = (s: Stage) => s.format === "group" || s.format === "round_robin";
const elimination = (s: Stage) =>
    s.format === "single_elim" || s.format === "double_elim";

const outcomeLabel: Record<string, string> = {
    upper: "Upper bracket",
    lower: "Lower bracket",
    eliminated: "Eliminated"
};

const label = (s: Stage) =>
    s.format === "round_robin"
        ? "Round robin"
        : s.format === "group"
          ? `${s.group_count} groups`
          : s.format === "double_elim"
            ? "Double elimination"
            : "Single elimination";

function Crest({ name }: { name: string }) {
    return (
        <span aria-hidden className="crest badge">
            {name
                .split(" ")
                .map(part => part[0])
                .join("")
                .slice(0, 2)}
        </span>
    );
}

/** Snake distribution, mirroring api.services.brackets.build_groups. */
function snake(entries: Entry[], count: number) {
    const ordered = [...entries].sort(
        (a, b) =>
            (a.seed ?? 1e6) - (b.seed ?? 1e6) || a.name.localeCompare(b.name)
    );
    const buckets: Entry[][] = Array.from({ length: count }, () => []);
    ordered.forEach((entry, i) => {
        const row = Math.floor(i / count);
        const col = i % count;
        buckets[row % 2 === 0 ? col : count - 1 - col].push(entry);
    });
    return buckets;
}

export function Groups({
    stages,
    entries,
    started
}: {
    stages: Stage[];
    entries: Entry[];
    started: boolean;
}) {
    const list = stages.filter(grouped);
    if (!list.length)
        return (
            <p className="muted p-6 text-center">
                No group stage. Add one before the event starts.
            </p>
        );
    return (
        <div className="grid gap-6 py-4">
            {list.map(stage => {
                const count =
                    stage.format === "round_robin" ? 1 : stage.group_count;
                const preview = stage.groups.length
                    ? null
                    : snake(entries, Math.max(1, count));
                const groups = stage.groups.length
                    ? stage.groups.map(g => ({
                          name: g.name,
                          rows: g.standings.map(row => ({
                              key: row.entry.id,
                              rank: row.rank,
                              name: row.entry.name,
                              tag: row.entry.tag,
                              record: `${row.match_wins}–${row.match_losses}`
                          }))
                      }))
                    : (preview ?? []).map((bucket, i) => ({
                          name:
                              count === 1
                                  ? stage.name
                                  : "Group " + String.fromCharCode(65 + i),
                          rows: bucket.map((entry, j) => ({
                              key: entry.id,
                              rank: j + 1,
                              name: entry.name,
                              tag: entry.tag,
                              record: null
                          }))
                      }));
                return (
                    <section key={stage.id}>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h2 className="kicker">
                                {stage.name} · {label(stage)}
                            </h2>
                            <span className="muted text-xs">
                                BO{stage.best_of} ·{" "}
                                {stage.groups.length
                                    ? "live standings"
                                    : started
                                      ? "fixtures not drawn"
                                      : "preview from seeds"}
                            </span>
                        </div>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            {groups.map(group => (
                                <article key={group.name} className="panel p-4">
                                    <h3 className="kicker">{group.name}</h3>
                                    {!group.rows.length && (
                                        <p className="muted mt-3 text-sm">
                                            Waiting for teams.
                                        </p>
                                    )}
                                    {group.rows.map(row => (
                                        <div
                                            key={row.key}
                                            className="flex items-center gap-2 border-t border-white/5 py-2 text-sm"
                                        >
                                            <span className="w-5 shrink-0 text-lime-300">
                                                {row.rank}
                                            </span>
                                            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                                                <Crest name={row.name} />
                                                {row.name}
                                                {row.tag && (
                                                    <small className="muted ml-2">
                                                        [{row.tag}]
                                                    </small>
                                                )}
                                            </span>
                                            <span className="muted shrink-0 text-xs">
                                                {row.record ?? "–"}
                                            </span>
                                        </div>
                                    ))}
                                </article>
                            ))}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}

export function Rules({
    slug,
    stages,
    editable
}: {
    slug: string;
    stages: Stage[];
    editable: boolean;
}) {
    const from = stages.filter(grouped);
    const to = stages.filter(elimination);
    if (!from.length)
        return (
            <p className="muted p-6 text-center">
                Add a group or round-robin stage first. Advancement rules feed
                the elimination stage that follows it.
            </p>
        );
    return (
        <div className="grid gap-5 py-4">
            {from.map(stage => (
                <section key={stage.id}>
                    <h2 className="kicker">{stage.name} rules</h2>
                    {!stage.advancement_rules.length && (
                        <p className="muted mt-2">
                            No rules yet
                            {to.length
                                ? " — every team is eliminated when the stage ends."
                                : "."}
                        </p>
                    )}
                    {stage.advancement_rules.map(r => {
                        const target = to.find(s => s.id === r.to_stage);
                        return (
                            <div
                                key={r.id}
                                className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 py-3"
                            >
                                <p className="text-sm">
                                    <span className="text-lime-300">
                                        Rank {r.rank_from}
                                        {r.rank_to && r.rank_to !== r.rank_from
                                            ? `–${r.rank_to}`
                                            : ""}
                                    </span>{" "}
                                    → {outcomeLabel[r.outcome] ?? r.outcome}
                                    {target ? ` · ${target.name}` : ""}
                                </p>
                                {editable && (
                                    <form action={rule}>
                                        <input
                                            type="hidden"
                                            name="event"
                                            value={slug}
                                        />
                                        <input
                                            type="hidden"
                                            name="op"
                                            value="delete"
                                        />
                                        <input
                                            type="hidden"
                                            name="id"
                                            value={r.id}
                                        />
                                        <button className="secondary text-rose-300">
                                            Remove
                                        </button>
                                    </form>
                                )}
                            </div>
                        );
                    })}
                    {editable && (
                        <form
                            action={rule}
                            className="mt-3 grid grid-cols-2 items-end gap-3 border-t border-white/10 pt-3 sm:grid-cols-5"
                        >
                            <input type="hidden" name="event" value={slug} />
                            <input type="hidden" name="op" value="create" />
                            <input
                                type="hidden"
                                name="from_stage"
                                value={stage.id}
                            />
                            <label>
                                From rank
                                <input
                                    name="rank_from"
                                    type="number"
                                    min={1}
                                    required
                                    defaultValue={1}
                                />
                            </label>
                            <label>
                                To rank
                                <input
                                    name="rank_to"
                                    type="number"
                                    min={1}
                                    placeholder="same"
                                />
                            </label>
                            <label>
                                Outcome
                                <select name="outcome" defaultValue="upper">
                                    <option value="upper">Upper bracket</option>
                                    <option value="lower">Lower bracket</option>
                                    <option value="eliminated">Eliminated</option>
                                </select>
                            </label>
                            <label>
                                Stage
                                <select name="to_stage" defaultValue="">
                                    <option value="">None</option>
                                    {to.map(s => (
                                        <option key={s.id} value={s.id}>
                                            {s.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <button className="primary">Add rule</button>
                        </form>
                    )}
                </section>
            ))}
        </div>
    );
}
