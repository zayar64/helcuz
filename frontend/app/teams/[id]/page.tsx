import { notFound } from 'next/navigation';
import { api, readable, type Entry, type Match } from '../../api';
import { Brand } from '../../../components/brand';

export default async function TeamDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id)) notFound();

  let team: any;
  try {
    team = await api('teams/' + id + '/');
  } catch {
    notFound();
  }

  return (
    <main className="wrap py-8 space-y-6">
      <Brand note="Team Profile" />
      <section className="panel p-6 md:p-8">
        <div className="flex items-center gap-4">
          {team.logo_url && <img src={team.logo_url} alt="" className="h-16 w-16 rounded-xl object-cover border border-white/10" />}
          <div>
            <p className="kicker">MLBB Team</p>
            <h1 className="display text-3xl sm:text-4xl">{team.name}</h1>
          </div>
        </div>
        <div className="mt-6 border-t border-white/10 pt-4">
          <h2 className="text-xl font-bold mb-3">Roster</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {team.players?.map((p: any) => (
              <div key={p.player_id ?? p.ign} className="rounded-lg bg-white/5 p-3 flex justify-between items-center">
                <span>{p.ign}</span>
                <span className="muted text-xs">{p.substitute ? 'Substitute' : 'Starter'} · {p.game_id} ({p.server_id})</span>
              </div>
            ))}
          </div>
        </div>
      </section>
      <a className="secondary inline-block" href="/">← Back to dashboard</a>
    </main>
  );
}