import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Menu, MenuHeader, MenuItem, useMenuTrigger } from '@/components/Menu';
import type { PlaylistDetailsEdit } from '@/data/music/api';
import { deleteOwnedPlaylist, playlistQuery, savePlaylistDetails } from '@/data/music/queries';
import { detailButton } from './DetailHeader';

interface PlaylistActionsProps {
  title: string;
  description: string | null;
  savedInBrowser?: boolean;
  onEdit: (edit: PlaylistDetailsEdit) => Promise<void> | void;
  onDelete: () => Promise<void> | void;
  onDeleted?: () => void;
}

type Action = 'edit' | 'delete';

export function PlaylistActions(props: PlaylistActionsProps) {
  const menu = useMenuTrigger();
  return <PlaylistActionsMenu {...props} menu={menu} />;
}

export function LibraryPlaylistCard({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const menu = useMenuTrigger();
  // Library cards include saved playlists. Check the detail page for ownership only when needed.
  const playlist = useInfiniteQuery({ ...playlistQuery(id), enabled: menu.origin !== null });
  const header = playlist.data?.pages[0]?.header;
  const unavailable = header?.owned ? null : header ? (
    <MenuHeader>Only the owner can edit or delete this playlist.</MenuHeader>
  ) : playlist.isError && !playlist.isFetching ? (
    <MenuItem onSelect={() => void playlist.refetch()}>Couldn’t load options. Try Again</MenuItem>
  ) : (
    <MenuHeader><span role="status">Loading playlist options…</span></MenuHeader>
  );

  return (
    <li className="relative">
      <div onContextMenu={menu.onContextMenu}>{children}</div>
      <PlaylistActionsMenu
        menu={menu}
        artwork
        unavailable={unavailable}
        title={header?.title || title}
        description={header?.description ?? null}
        onEdit={(edit) => savePlaylistDetails(id, edit)}
        onDelete={() => deleteOwnedPlaylist(id)}
      />
    </li>
  );
}

function PlaylistActionsMenu({ menu, artwork, unavailable, ...props }: PlaylistActionsProps & {
  menu: ReturnType<typeof useMenuTrigger>;
  artwork?: boolean;
  unavailable?: ReactNode;
}) {
  const { origin, close, trigger } = menu;
  const [action, setAction] = useState<Action | null>(null);
  const label = artwork ? `Options for ${props.title}` : 'Playlist options';
  const buttonClass = artwork
    ? 'absolute top-2 right-2 z-3 grid size-8 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80'
    : detailButton.circle;

  function select(next: Action) {
    origin?.anchor.focus({ preventScroll: true });
    close();
    setAction(next);
  }

  return (
    <>
      <button type="button" className={buttonClass} aria-label={label} title={label} {...trigger}>
        <Ellipsis size={18} />
      </button>
      {origin && (
        <Menu key={unavailable ? 'unavailable' : 'actions'} {...origin} label={label} onClose={close}>
          {unavailable ?? (
            <>
              <MenuItem icon={<Pencil size={15} />} onSelect={() => select('edit')}>Edit Playlist</MenuItem>
              <MenuItem icon={<Trash2 size={15} />} onSelect={() => select('delete')} destructive>Delete Playlist</MenuItem>
            </>
          )}
        </Menu>
      )}
      {action && <PlaylistDialog {...props} action={action} onDismiss={() => setAction(null)} />}
    </>
  );
}

function PlaylistDialog({ title, description, savedInBrowser, onEdit, onDelete, onDeleted, action, onDismiss }:
  PlaylistActionsProps & { action: Action; onDismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [initial] = useState({ title, description: description ?? '' });
  const [name, setName] = useState(initial.title);
  const [notes, setNotes] = useState(initial.description);
  const deleting = action === 'delete';
  const edit: PlaylistDetailsEdit = {
    ...(name.trim() !== initial.title && { title: name.trim() }),
    ...(notes !== initial.description && { description: notes }),
  };
  const changed = edit.title !== undefined || edit.description !== undefined;
  const mutation = useMutation({
    mutationFn: async () => deleting ? onDelete() : onEdit(edit),
  });

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function dismiss() {
    dialog.current?.close();
    onDismiss();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.isPending || (!deleting && (!name.trim() || !changed))) return;
    mutation.mutate(undefined, {
      onSuccess: () => {
        dismiss();
        if (deleting) onDeleted?.();
      },
    });
  }

  return (
    <dialog
      ref={dialog}
      role="dialog"
      aria-labelledby={headingId}
      className="m-auto max-h-[calc(100dvh-32px)] w-[min(440px,calc(100vw-32px))] rounded-(--radius-panel) border border-divider bg-page p-(--panel-padding) text-start text-primary shadow-glass backdrop:bg-scrim"
      onCancel={(event) => {
        event.preventDefault();
        if (!mutation.isPending) dismiss();
      }}
    >
      <form className="flex flex-col gap-4" onSubmit={submit} aria-busy={mutation.isPending}>
        <h2 id={headingId} className="type-title-2-emphasized">{deleting ? 'Delete Playlist' : 'Edit Playlist'}</h2>
        {deleting ? (
          <p className="type-body text-secondary break-words">
            Delete “{title}” {savedInBrowser ? 'from this browser' : 'from your YouTube Music library'}? This is permanent.
          </p>
        ) : (
          <>
            <label className="flex flex-col gap-1.5 type-body-emphasized">
              Name
              <input autoFocus className="text-field type-body" required value={name} disabled={mutation.isPending} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="flex flex-col gap-1.5 type-body-emphasized">
              Description
              <textarea className="text-field resize-y py-2 type-body" rows={3} value={notes} disabled={mutation.isPending} onChange={(event) => setNotes(event.target.value)} />
            </label>
          </>
        )}
        {mutation.isError && (
          <p className="type-body text-destructive" role="alert">
            {deleting ? 'Couldn’t delete this playlist. Try again.' : 'Couldn’t save your changes. Try again.'}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" autoFocus={deleting} className="secondary-action" disabled={mutation.isPending} onClick={dismiss}>Cancel</button>
          <button
            type="submit"
            className={deleting ? 'secondary-action text-destructive!' : 'primary-action'}
            disabled={mutation.isPending || (!deleting && (!name.trim() || !changed))}
          >
            {deleting ? (mutation.isPending ? 'Deleting…' : 'Delete Playlist') : (mutation.isPending ? 'Saving…' : 'Save Changes')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
