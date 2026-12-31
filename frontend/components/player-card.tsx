import type { RosterPlayer } from "../app/api";

/**
 * One roster slot, shared by the public teams tab and the organizer roster.
 * No hooks, so it renders inside both server and client components.
 */
export function PlayerCard({ player }: { player: RosterPlayer }) {
    return (
        <div
            className="player-card flex items-center gap-2"
            title={player.real_name}
        >
            {/*player.photo ? (
                <img
                    className="avatar"
                    src={player.photo}
                    alt=""
                    loading="lazy"
                />
            ) : (
                <span aria-hidden className="avatar grid place-items-center text-xs font-bold">
                    {player.ign.slice(0, 2).toUpperCase()}
                </span>
            )*/}

            <span className="min-w-0 flex-1">
                <span className="block truncate text-ellipsis text-sm">
                    {player.ign}
                </span>

                {/*player.real_name && (
                    <small className="muted block truncate text-ellipsis">
                        {player.real_name}
                    </small>
                )*/}
            </span>
        </div>
    );
}
