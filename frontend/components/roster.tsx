'use client';

import {useState} from 'react';
import type {Entry} from '../app/api';
import {Editor, type Team, type Player} from './catalog';
import {manage} from '../app/manage';

type Props = {teams:Team[]; players:Player[]; entries:Entry[]; event:number};
const seeds = Array.from({length:64},(_,i)=>i+1);

export function Roster(props:Props) {
  return <Registrations key={props.event} {...props}/>;
}

function Registrations({teams,players,entries,event}:Props) {
  const [editing,setEditing] = useState<number|'new'|null>(null);
  const entry = entries.find(e=>e.id===editing);
  const others = entries.filter(e=>e.id!==entry?.id);
  const taken = new Set(others.flatMap(e=>e.players.map(p=>p.player_id)));
  const available = teams.filter(t=>!others.some(e=>e.team_id===t.id));
  const openSeeds = seeds.filter(n=>!others.some(e=>e.seed===n));
  return <section className="p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="kicker">Draft registrations · {entries.length} / 64</h2>
        <nav className="mt-2 flex gap-5 text-sm font-bold text-lime-300">
          <a href="/admin?view=teams">Teams ↗</a><a href="/admin?view=players">Players ↗</a>
        </nav>
      </div>
      {entries.length>=64 ? <span className="muted">Tournament full</span> : !teams.some(t=>!entries.some(e=>e.team_id===t.id)) ?
        <a className="secondary" href="/admin?view=teams">＋ Add a catalog team</a> :
        <button className="primary" onClick={()=>setEditing('new')}>＋ Register team</button>}
    </div>
    <p className="muted my-4">Each team needs 5 starters before groups begin. Add up to 2 substitutes.</p>
    {!entries.length && <p className="rounded-xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-300">No registrations yet. Pick a team from your catalog to get started.</p>}
    {entries.map(e=>{
      const starters = e.players.filter(p=>!p.substitute).length;
      return <article key={e.id} className="border-t border-white/10 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <h3 className="font-bold"><span className="mr-2 text-lime-300">#{e.seed}</span>{e.name}</h3>
            <p className={starters===5?'muted':'text-sm text-amber-200'}>{starters}/5 starters · {e.players.length-starters}/2 subs</p>
          </div>
          <div className="flex gap-2">
            <button className="secondary" onClick={()=>setEditing(e.id)}>Edit</button>
            <form action={manage} onSubmit={ev=>{if(!confirm(`Remove ${e.name} and its lineup from this draft? Catalog records will be kept.`)) ev.preventDefault()}}>
              <input type="hidden" name="kind" value="entries"/><input type="hidden" name="op" value="delete"/>
              <input type="hidden" name="event" value={event}/><input type="hidden" name="id" value={e.id}/>
              <button className="secondary text-rose-300">Remove</button>
            </form>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">{e.players.map(p=><span key={p.player_id} className="rounded-lg bg-white/5 px-3 py-2 text-sm [overflow-wrap:anywhere]">{p.ign}{p.substitute && <small className="ml-2 text-violet-300">SUB</small>}</span>)}</div>
      </article>;
    })}
    {(editing==='new'||entry) && <Lineup key={editing} teams={available} players={players.filter(p=>!taken.has(p.id))} event={event} entry={entry} openSeeds={openSeeds} close={()=>setEditing(null)}/>}
  </section>;
}

function Lineup({teams,players,event,entry,openSeeds,close}:Omit<Props,'entries'> & {entry?:Entry; openSeeds:number[]; close:()=>void}) {
  const [query,setQuery] = useState('');
  const [limit,setLimit] = useState(20);
  const [picks,setPicks] = useState(()=>entry?.players.map(p=>({id:p.player_id,sub:p.substitute})) ?? []);
  const starters = picks.filter(p=>!p.sub).length;
  const subs = picks.length-starters;
  const matches = players.filter(p=>!picks.some(x=>x.id===p.id) &&
    [p.ign,p.name,p.game_id,p.server_id].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <Editor title={entry?'Edit registration':'Register team'} label={entry?'Save changes':'Register team'} close={close}>
    <input type="hidden" name="kind" value="entries"/><input type="hidden" name="op" value={entry?'update':'create'}/>
    <input type="hidden" name="event" value={event}/>{entry && <input type="hidden" name="id" value={entry.id}/>}
    <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-3">
      <label>Team<select required name="team_id" defaultValue={entry?.team_id??''}>
        <option disabled value="">Choose team</option>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </select></label>
      <label>Seed<select required name="seed" defaultValue={entry?.seed??openSeeds[0]}>{openSeeds.map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    </div>
    <div>
      <p className="kicker mb-2" aria-live="polite">Starters {starters}/5 · Subs {subs}/2</p>
      {picks.map(p=>{
        const player = players.find(x=>x.id===p.id);
        return <div key={p.id} className="flex items-center gap-2 border-t border-white/5 py-1">
          <input type="hidden" name={p.sub?'subs':'starters'} value={p.id}/>
          <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{player?.ign}<small className="block text-slate-400">{player?.game_id} / {player?.server_id}</small></span>
          <select aria-label={'Role for '+player?.ign} value={p.sub?'sub':'starter'} onChange={e=>setPicks(picks.map(x=>x.id===p.id?{...x,sub:e.target.value==='sub'}:x))}>
            <option value="starter" disabled={p.sub && starters>=5}>Starter</option>
            <option value="sub" disabled={!p.sub && subs>=2}>Sub</option>
          </select>
          <button type="button" className="size-11 text-xl text-rose-300" aria-label={'Remove '+player?.ign} onClick={()=>setPicks(picks.filter(x=>x.id!==p.id))}>×</button>
        </div>;
      })}
    </div>
    {picks.length<7 && <div>
      <label>Available players · {matches.length}<input type="search" placeholder="Search IGN, name or ID" value={query} onChange={e=>{setQuery(e.target.value);setLimit(20)}}/></label>
      <p className="my-2 text-xs text-slate-400">Players on other teams in this draft are hidden.</p>
      <div className="max-h-56 overflow-y-auto rounded-xl bg-black/15">
        {matches.slice(0,limit).map(p=><button type="button" key={p.id} className="flex w-full items-center justify-between gap-3 border-b border-white/5 p-3 text-left text-sm hover:bg-white/5"
          onClick={()=>{setPicks([...picks,{id:p.id,sub:starters>=5}]);setQuery('');setLimit(20)}}>
          <span className="min-w-0 [overflow-wrap:anywhere]"><strong>{p.ign}</strong>{p.name && ' · '+p.name}<small className="block text-slate-400">{p.game_id} / {p.server_id}</small></span>
          <span className="shrink-0 font-bold text-lime-300">＋ {starters<5?'Starter':'Sub'}</span>
        </button>)}
        {!matches.length && <p className="muted p-3">{query?'No matches.':'No available players.'}</p>}
        {matches.length>limit && <button type="button" className="secondary w-full" onClick={()=>setLimit(limit+20)}>Show more</button>}
      </div>
    </div>}
  </Editor>;
}
