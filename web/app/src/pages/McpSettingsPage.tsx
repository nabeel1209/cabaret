import { Check, Copy } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { config } from '@/config';
import { moodPlaylistPastePath } from '@/data/music/localPlaylists';
import { settingsUi } from './settingsStyles';

const examplePrompt = 'Make a Cabaret playlist with 15 songs for a rainy night. Mix Indonesian indie and mellow jazz, then give me the import link.';

function serverUrl(): string | null {
  if (!config.mcpUrl) return null;
  try {
    const url = new URL(config.mcpUrl, window.location.origin);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function CopyButton({ text, label, appearance = 'regular' }: {
  text: string; label: string; appearance?: 'regular' | 'compact' | 'icon';
}) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const compact = appearance !== 'regular';
  const iconOnly = appearance === 'icon';

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <div className={iconOnly ? 'contents' : 'min-w-0'}>
      <button
        type="button"
        className={iconOnly ? 'compact-action' : compact ? 'compact-action min-w-20' : 'secondary-action'}
        aria-label={compact ? label : undefined}
        title={iconOnly ? (status === 'copied' ? 'Copied' : label) : undefined}
        onClick={() => void copy()}
      >
        {status === 'copied' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
        {!iconOnly && (compact ? (status === 'copied' ? 'Copied' : 'Copy') : label)}
      </button>
      <span role="status" className={status === 'failed' ? 'col-span-full type-callout text-secondary' : 'sr-only'}>
        {status === 'copied' ? 'Copied' : status === 'failed' ? 'Select the text and copy it manually.' : ''}
      </span>
    </div>
  );
}

const panelInset = 'px-(--panel-padding) py-3';
const panelRow = `grid min-w-0 gap-2 type-body ${panelInset}`;

function McpSection({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section className="grid min-w-0 gap-2">
      <h2 className="type-title-1-emphasized">{title}</h2>
      <div className={`${settingsUi.group} divide-y divide-quaternary`}>{children}</div>
      {note && <p className="px-(--panel-padding) type-callout text-secondary">{note}</p>}
    </section>
  );
}

function CommandSnippet({ command, label, className = '' }: { command: string; label: string; className?: string }) {
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-nav bg-quinary p-3 ${className}`}>
      <code className="self-center select-text font-mono type-callout text-primary [overflow-wrap:anywhere]">{command}</code>
      <CopyButton text={command} label={label} appearance="icon" />
    </div>
  );
}

export default function McpSettingsPage() {
  const url = serverUrl();
  const shellUrl = url && `'${url.replaceAll("'", "'\\''")}'`;
  return (
    <div className={settingsUi.centered}>
      <PageHeader title="Playlist MCP" />
      <div className={`${settingsUi.body} grid gap-(--section-gap)`}>
        <p className="type-body text-secondary">Ask your assistant for a playlist based on your mood, then import it into Cabaret.</p>

        <McpSection title="Connection">
          {url ? (
            <div className={panelRow}>
              <label htmlFor="playlist-mcp-url" className="type-body-emphasized">MCP server URL</label>
              <input id="playlist-mcp-url" className="text-field block w-full font-mono type-callout" value={url} readOnly onFocus={(event) => event.currentTarget.select()} />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <CopyButton text={url} label="Copy URL" />
                <span className="type-callout text-secondary">Streamable HTTP · No authentication</span>
              </div>
            </div>
          ) : (
            <p className={panelRow}>This Cabaret site has not configured a public MCP connection.</p>
          )}
        </McpSection>

        {shellUrl && (
          <McpSection title="Connect your assistant">
            <div className={panelRow}>
              <h3 className="type-body-emphasized">Codex</h3>
              <p className="text-secondary">Open Settings → MCP servers → Add server. Name it <strong>Cabaret</strong>, choose <strong>Streamable HTTP</strong> and paste the URL. Save and restart Codex.</p>
              <details>
                <summary className="cursor-pointer type-callout-emphasized text-key">Codex CLI command</summary>
                <CommandSnippet className="mt-2" command={`codex mcp add bitchord --url ${shellUrl}`} label="Copy Codex command" />
              </details>
            </div>
            <div className={panelRow}>
              <h3 className="type-body-emphasized">Claude Code</h3>
              <CommandSnippet command={`claude mcp add --transport http bitchord --scope user ${shellUrl}`} label="Copy Claude Code command" />
            </div>
            <div className={panelRow}>
              <h3 className="type-body-emphasized">Other assistants</h3>
              <p className="text-secondary">In a client that supports remote MCP, add Cabaret as a Streamable HTTP server and paste the URL. ChatGPT on the web uses a <a className="text-key hover:underline" href="https://learn.chatgpt.com/docs/extend/mcp" target="_blank" rel="noreferrer">plugin setup</a>.</p>
            </div>
          </McpSection>
        )}

        <McpSection title="Make a playlist" note="A YouTube sign-in is needed only if you choose to save a private copy to YouTube Music.">
          <div className={panelInset}>
            <div className="grid gap-2 rounded-nav border border-quaternary bg-quinary p-3">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <h3 className="type-callout-emphasized text-secondary">Example prompt</h3>
                <CopyButton text={examplePrompt} label="Copy example prompt" appearance="compact" />
              </div>
              <blockquote className="m-0 select-text type-body-tall text-primary">{examplePrompt}</blockquote>
            </div>
          </div>
          <div className={panelInset}>
            <ol className="m-0 list-decimal space-y-2 ps-5 type-body-tall text-secondary">
              <li>Open the link your assistant returns, or paste it into <PrefetchLink className="text-key hover:underline" to={moodPlaylistPastePath}>Import from MCP</PrefetchLink>.</li>
              <li>With the <PrefetchLink className="text-key hover:underline" to="/extension">Cabaret extension</PrefetchLink> installed, choose <strong>Find Songs</strong> to preview the matches.</li>
              <li>Choose <strong>Save to YouTube Music</strong> for a private playlist, or <strong>Save in This Browser</strong> to keep it in <PrefetchLink className="text-key hover:underline" to="/playlists/local">Local Playlists</PrefetchLink>.</li>
            </ol>
          </div>
        </McpSection>
      </div>
    </div>
  );
}
