// @vitest-environment happy-dom

import type { Innertube } from 'youtubei.js/web';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLIENT_ORDER, onSessionChanged, resolvePlayer, type PlayerClientName } from './resolver';

vi.mock('./botguard', () => ({ botguard: { mint: vi.fn() } }));
vi.mock('youtubei.js/web', () => ({
  Utils: { generateRandomString: () => 'test' },
  YT: { VideoInfo: class {
    constructor([response]: object[]) {
      Object.assign(this, response);
    }
  } },
}));

const playable = {
  playability_status: { status: 'OK' },
  streaming_data: { server_abr_streaming_url: 'https://example.test/stream' },
};

function session(execute: ReturnType<typeof vi.fn>): Innertube {
  return { actions: { execute }, session: { context: { client: {} } } } as unknown as Innertube;
}

afterEach(onSessionChanged);

describe('YouTube client fallbacks', () => {
  it('tries YouTube again when returning to a track after a temporary failure', async () => {
    const execute = vi.fn().mockRejectedValue(new Error('temporary network failure'));
    const yt = session(execute);
    await expect(resolvePlayer(yt, 'retry-track')).rejects.toThrow('temporary network failure');
    expect(execute).toHaveBeenCalledTimes(CLIENT_ORDER.length);
    execute.mockResolvedValue(playable);
    await expect(resolvePlayer(yt, 'retry-track')).resolves.toMatchObject({ client: 'VISIONOS' });
  });

  it('continues with unused clients after a player request or stream fails in the same load', async () => {
    const execute = vi.fn()
      .mockRejectedValueOnce(new Error('temporary network failure'))
      .mockResolvedValue(playable);
    const yt = session(execute);
    const tried = new Set<PlayerClientName>();
    await expect(resolvePlayer(yt, 'fallback-track', tried)).resolves.toMatchObject({ client: 'YTMUSIC' });
    await expect(resolvePlayer(yt, 'fallback-track', tried)).resolves.toMatchObject({ client: 'WEB' });
    expect([...tried]).toEqual(['VISIONOS', 'YTMUSIC', 'WEB']);
  });
});
