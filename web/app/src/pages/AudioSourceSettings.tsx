import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { Select } from '@/components/Select';
import { checkAddon } from '@/playback/audioSources';
import { addonBaseUrl, AUDIO_QUALITIES, useAudioSources, type AudioQuality } from '@/playback/sourceSettings';
import { usePlayer } from '@/state/player';
import { settingsUi } from './settingsStyles';

const iconButton = 'grid size-7 place-items-center rounded-[6px] text-secondary hover:bg-quaternary hover:text-primary focus-visible:bg-quaternary disabled:opacity-35';

export function AudioQualitySetting({ detailed = false, children }: { detailed?: boolean; children?: ReactNode }) {
  const { quality, update } = useAudioSources();
  const stream = usePlayer((state) => state.nowPlaying?.stream);
  return (
    <>
      <h2 className={settingsUi.sectionHeader}>Audio</h2>
      <section className={settingsUi.group}>
        <label className={settingsUi.controlRow}>
          <span className={settingsUi.rowText}>
            <span>Streaming Quality</span>
            {detailed && <span className={settingsUi.rowDetail}>{AUDIO_QUALITIES.find((choice) => choice.value === quality)?.detail}</span>}
          </span>
          <Select<AudioQuality> label="Streaming Quality" value={quality} options={AUDIO_QUALITIES} onChange={(value) => update({ quality: value })} />
        </label>
        {detailed && stream && (
          <div className={settingsUi.row}>
            <span>Now Playing</span>
            <span className={settingsUi.value}>
              {[stream.source ?? 'YouTube Music', stream.lossless && 'Lossless', stream.codec,
                stream.bitrateKbps && `${stream.bitrateKbps} kbps`].filter(Boolean).join(' · ')}
            </span>
          </div>
        )}
        {children}
      </section>
    </>
  );
}

function AudioSourceSettings() {
  const { addons, update } = useAudioSources();
  const [url, setUrl] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function move(index: number, delta: -1 | 1) {
    const next = [...addons];
    const destination = index + delta;
    [next[index], next[destination]] = [next[destination]!, next[index]!];
    update({ addons: next });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const normalized = addonBaseUrl(url);
    if (!normalized || addons.some((item) => item.url !== editing && item.url === normalized)) {
      setError(normalized ? 'This addon is already in your list.' : 'Enter an HTTPS addon URL.');
      return;
    }
    setError(null);
    setChecking(true);
    try {
      const addon = await checkAddon(normalized);
      const current = useAudioSources.getState().addons;
      update({ addons: editing ? current.map((item) => item.url === editing ? { ...addon, enabled: item.enabled } : item) : [...current, addon] });
      setUrl('');
      setEditing(null);
    } catch (failure) {
      setError(failure instanceof TypeError ? 'The browser could not reach this addon. Check its address and CORS settings.'
        : failure instanceof Error ? failure.message : 'Could not check the addon.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <>
      <AudioQualitySetting detailed />
      <p className={settingsUi.footer}>Changes apply when a new stream loads. Listen Together uses YouTube Music for consistent timing.</p>

      <h2 className={settingsUi.sectionHeader}>Audio Sources</h2>
      <section className={settingsUi.group}>
        {addons.map((addon, index) => (
          <div key={addon.url} className={`${settingsUi.row} gap-2`}>
            <label className="flex min-w-0 flex-1 items-center gap-2">
              <input className={settingsUi.switch} type="checkbox" role="switch" aria-label={`Enable ${addon.name}`} checked={addon.enabled}
                onChange={(event) => update({ addons: addons.map((item) => item.url === addon.url ? { ...item, enabled: event.currentTarget.checked } : item) })} />
              <span className={`${settingsUi.rowText} min-w-0`}>
                <span className="truncate">{addon.name}</span>
                <span className={`${settingsUi.rowDetail} truncate`}>{new URL(addon.url).host}</span>
              </span>
            </label>
            <div className="flex shrink-0 gap-0.5">
              <button className={iconButton} aria-label={`Move ${addon.name} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15} /></button>
              <button className={iconButton} aria-label={`Move ${addon.name} down`} disabled={index === addons.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15} /></button>
              <button className={iconButton} aria-label={`Edit ${addon.name}`} disabled={checking} onClick={() => { setEditing(addon.url); setUrl(addon.url); setError(null); }}><Pencil size={14} /></button>
              <button className={iconButton} aria-label={`Remove ${addon.name}`} disabled={checking} onClick={() => {
                update({ addons: addons.filter((item) => item.url !== addon.url) });
                if (editing === addon.url) { setEditing(null); setUrl(''); setError(null); }
              }}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
        <form className={`${settingsUi.row} flex-wrap gap-2`} onSubmit={(event) => void save(event)}>
          <input className={`${settingsUi.input} min-w-0 flex-1`} type="url" aria-label="Addon URL" placeholder="https://addon.example.com" value={url}
            disabled={checking} required onChange={(event) => setUrl(event.currentTarget.value)} />
          <button className={settingsUi.inlineButton} disabled={checking || !url.trim()} type="submit">{checking ? 'Checking…' : editing ? 'Save Addon' : 'Add Addon'}</button>
          {editing && <button className={settingsUi.inlineButton} type="button" disabled={checking} onClick={() => { setEditing(null); setUrl(''); setError(null); }}>Cancel</button>}
          {error && <p role="alert" className="basis-full type-callout text-red">{error}</p>}
        </form>
      </section>
      <p className={settingsUi.footer}>High and Lossless try enabled addons in this order before YouTube Music. Addons must allow this site to load their catalogue and audio.</p>
    </>
  );
}


export default function AudioSourcesPage() {
  return (
    <>
      <PageHeader title="Audio Sources" />
      <div className="mx-(--body-gutter) max-w-[1050px]">
        <AudioSourceSettings />
      </div>
    </>
  );
}
