// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor, cleanup } from '@testing-library/react';
import { resetMeForTests, useMe } from '../src/me';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); resetMeForTests(); });

describe('useMe', () => {
  it('실패한 /api/me는 기억하지 않고 다음에 다시 시도한다', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ email: 'a@x.com', owner: true, shared: false }) });
    vi.stubGlobal('fetch', fetchMock);
    const first = renderHook(() => useMe());
    await waitFor(() => expect(first.result.current).toEqual({ email: '', owner: false, shared: false }));
    first.unmount();
    const second = renderHook(() => useMe());
    await waitFor(() => expect(second.result.current?.owner).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
