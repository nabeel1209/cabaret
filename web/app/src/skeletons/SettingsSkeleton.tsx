import type { ReactNode } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { SkeletonBlock, SkeletonLine } from '@/components/Skeleton';
import { settingsUi } from '@/pages/settingsStyles';

type Row = 'value' | 'control' | 'integration' | 'detail' | 'swatches' | 'color';

function Group({ title, rows }: { title?: string; rows: Row[] }) {
  return (
    <>
      {title && <h2 className={settingsUi.sectionHeader}>{title}</h2>}
      <section className={settingsUi.group} aria-hidden="true">
        {rows.map((kind, i) => (
          <div key={i} className={kind === 'integration' ? settingsUi.integration : `${settingsUi.row} flex-wrap gap-x-3`}>
            {kind === 'integration' && <SkeletonBlock width={24} height={24} radius={6} />}
            <div>
              {kind === 'swatches' ? (
                <div className="relative inline-flex items-center">
                  <span className="invisible">Accent color</span>
                  <SkeletonBlock className="absolute inset-x-0" height={11} />
                </div>
              ) : (
                <SkeletonLine lineHeight={20} fontSize={14} width={kind === 'detail' ? 96 : 86} />
              )}
              {kind === 'detail' && <SkeletonLine lineHeight={15} fontSize={12} width="min(190px, 48vw)" />}
            </div>
            {kind === 'swatches' ? (
              <div className="flex flex-wrap">
                {Array.from({ length: 5 }, (_, index) => (
                  <div className="grid size-11 place-items-center" key={index}><SkeletonBlock width={24} height={24} radius="50%" /></div>
                ))}
              </div>
            ) : kind === 'color' ? (
              <div className={settingsUi.value}>
                <SkeletonLine lineHeight={20} fontSize={14} width={68} />
                <SkeletonBlock width={40} height={36} radius={6} />
              </div>
            ) : kind === 'control' || kind === 'detail' ? (
              <SkeletonBlock width={kind === 'detail' ? 39 : 74} height={kind === 'detail' ? 23 : 32} radius="var(--radius-pill)" />
            ) : (
              <SkeletonLine lineHeight={20} fontSize={14} width={58} />
            )}
          </div>
        ))}
      </section>
    </>
  );
}

export function SettingsSkeleton() {
  return (
    <div aria-busy="true">
      <PageHeader title="Settings" />
      <div className="settings-columns mx-(--body-gutter)">
        <div className="min-w-0">
          <Group title="Appearance" rows={['control', 'swatches', 'color']} />
          <Group title="Account & Integrations" rows={['integration', 'integration', 'integration', 'integration', 'detail', 'detail']} />
          <Group title="Apple Music" rows={['integration', 'detail', 'detail']} />
        </div>
        <div className="min-w-0">
          <Group title="Playback" rows={['detail', 'control', 'detail']} />
          <Group title="Audio" rows={['control', 'value']} />
          <Group title="Lyrics" rows={['value', 'value']} />
          <Group title="Listen Together" rows={['integration']} />
        </div>
      </div>
    </div>
  );
}

function SettingsPageSkeleton({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={settingsUi.centered} aria-busy="true">
      <PageHeader title={title} />
      <div className={settingsUi.body}>{children}</div>
    </div>
  );
}

export function AudioSourcesSkeleton() {
  return (
    <div aria-busy="true">
      <PageHeader title="Audio Sources" />
      <div className="mx-(--body-gutter) max-w-[1050px]">
        <Group title="Audio" rows={['detail']} />
        <Group title="Audio Sources" rows={['control']} />
      </div>
    </div>
  );
}

export function DiscordSkeleton() {
  return <SettingsPageSkeleton title="Discord"><Group rows={['value']} /></SettingsPageSkeleton>;
}

export function ListenTogetherSkeleton() {
  return (
    <SettingsPageSkeleton title="Listen Together">
      <div className="mb-4">
        <SkeletonLine lineHeight={18} fontSize={13} width="85%" />
        <SkeletonLine lineHeight={18} fontSize={13} width="58%" />
      </div>
      <Group rows={['control', 'detail', 'control']} />
      <Group title="You" rows={['control', 'control']} />
    </SettingsPageSkeleton>
  );
}

export function ExtensionSkeleton() {
  return (
    <div aria-busy="true">
      <PageHeader title="BitChord Extension" />
      <div className={settingsUi.body}>
        <Group rows={['value', 'value']} />
        <Group title="Get the extension" rows={['integration', 'integration']} />
        <Group title="Integrations" rows={['integration', 'integration', 'integration']} />
      </div>
    </div>
  );
}

export function SpotifyImportSkeleton() {
  return (
    <div aria-busy="true">
      <PageHeader title="Import from Spotify" />
      <div className="mx-(--body-gutter) mt-5 mb-6 flex max-w-xl flex-col items-start gap-3">
        <SkeletonLine lineHeight={16} fontSize={13} width={142} />
        <SkeletonBlock width="100%" height="var(--control-height)" radius={10} />
        <SkeletonBlock width={96} height="var(--control-height)" radius="var(--radius-pill)" />
      </div>
    </div>
  );
}
