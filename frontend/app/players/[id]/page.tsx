import { notFound } from 'next/navigation';
import { api } from '../../api';
import { Brand } from '../../../components/brand';

export default async function PlayerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id)) notFound();

  let player: any;
  try {
    player = await api('players/' + id + '/');
  } catch {
    notFound();
  }

  return (
    <main className="wrap py-8 space-y-6">
      <Brand note="Player Profile" />
      <section className="panel p-6 md:p-8">
        <p className="kicker">MLBB Player Account</p>
        <h1 className="display text-3xl sm:text-4xl mt-1">{player.ign}</h1>
        <p className="muted mt-2">{player.name || 'No legal name specified'}</p>
        <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-4 border-t border-white/10 pt-4">
          <div className="panel p-4"><p className="kicker">Game ID</p><strong className="text-lg">{player.game_id}</strong></div>
          <div className="panel p-4"><p className="kicker">Server ID</p><strong className="text-lg">{player.server_id}</strong></div>
          <div className="panel p-4"><p className="kicker">Status</p><strong className="text-lg">{player.locked ? 'Locked / Active' : 'Available'}</strong></div>
        </div>
      </section>
      <a className="secondary inline-block" href="/">← Back to dashboard</a>
    </main>
  );
}