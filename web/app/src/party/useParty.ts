import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { createParty, joinParty, leaveParty } from './listenTogether';

export { controlsLocked, useParty } from './listenTogether';

type MembershipAction =
  | { type: 'start'; autoplayEnabled: boolean; maxMembers?: number }
  | { type: 'join'; code: string; server: string | null }
  | { type: 'leave' };

const membershipKey = ['party', 'membership'] as const;

/** The queue and Settings act on the same session, including while a panel is closed. */
export function usePartyMembership() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationKey: membershipKey,
    mutationFn: async (action: MembershipAction) => {
      switch (action.type) {
        case 'start':
          await createParty({ autoplayEnabled: action.autoplayEnabled, maxMembers: action.maxMembers });
          break;
        case 'join':
          await joinParty(action.code, action.server);
          break;
        case 'leave':
          await leaveParty();
          break;
      }
    },
  });
  const busy = useIsMutating({ mutationKey: membershipKey }) > 0;

  function submit(action: MembershipAction, onSuccess?: () => void) {
    if (!client.isMutating({ mutationKey: membershipKey })) mutation.mutate(action, { onSuccess });
  }

  return { busy, error: mutation.error, submit };
}
