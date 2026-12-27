import { describe, expect, it, vi } from 'vitest';
import { KidnetApiError, createCreationsClient } from '../src/index.js';

function setup(status = 200, body: unknown = {}) {
  const fetchMock = vi.fn<typeof fetch>(
    async () => new Response(status === 204 ? null : JSON.stringify(body), { status }),
  );
  return { fetchMock, client: createCreationsClient({ fetch: fetchMock }) };
}

const input = { studioKind: 'paint' as const, title: 'My cat', data: { layers: [] } };
const json = { 'content-type': 'application/json' };

describe('creations client', () => {
  it('lists creations', async () => {
    const { client, fetchMock } = setup(200, { creations: [{ id: 'c1' }] });
    expect(await client.list()).toEqual([{ id: 'c1' }]);
    expect(fetchMock).toHaveBeenCalledWith('/api/creations', { method: 'GET', credentials: 'same-origin' });
  });

  it('creates with a JSON body', async () => {
    const { client, fetchMock } = setup(201, { id: 'c1', ...input });
    expect((await client.create(input)).id).toBe('c1');
    expect(fetchMock).toHaveBeenCalledWith('/api/creations', {
      method: 'POST',
      credentials: 'same-origin',
      headers: json,
      body: JSON.stringify(input),
    });
  });

  it('gets, updates and deletes by escaped id', async () => {
    const { client, fetchMock } = setup();
    await client.get('a/b');
    await client.update('a/b', { title: 'New' });
    await client.delete('a/b');
    expect(fetchMock.mock.calls.map(([url, init]) => [init?.method, url, init?.body])).toEqual([
      ['GET', '/api/creations/a%2Fb', undefined],
      ['PUT', '/api/creations/a%2Fb', '{"title":"New"}'],
      ['DELETE', '/api/creations/a%2Fb', undefined],
    ]);
  });

  it('accepts an empty delete response', async () => {
    await expect(setup(204).client.delete('c1')).resolves.toBeUndefined();
  });

  it('surfaces the error envelope, and copes without one', async () => {
    const denied = setup(403, { error: { code: 'quota_exhausted', message: 'Time is up' } }).client;
    const error = await denied.get('c1').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(KidnetApiError);
    expect(error).toMatchObject({ status: 403, code: 'quota_exhausted', message: 'Time is up' });

    const html = createCreationsClient({ fetch: async () => new Response('<html>', { status: 502 }) });
    await expect(html.list()).rejects.toMatchObject({ status: 502, code: 'http_error' });
  });
});
