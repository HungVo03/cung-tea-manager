import { afterEach, describe, expect, it, vi } from 'vitest'
import { drivePhotos } from '../apps/api/src/infrastructure/drive-photos'

afterEach(() => vi.unstubAllGlobals())

describe('Google Drive photo storage', () => {
  it('refreshes the owner token and saves and reads image bytes', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'access', expires_in: 3600 }))
      .mockResolvedValueOnce(Response.json({ id: 'file123' }))
      .mockResolvedValueOnce(Response.json({ parents: ['folder'], mimeType: 'image/png', trashed: false }))
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/png' } }),
      )
    vi.stubGlobal('fetch', fetchMock)
    const photos = drivePhotos({
      clientId: 'id',
      clientSecret: 'secret',
      refreshToken: 'refresh',
      folderId: 'folder',
    })
    const id = await photos.save('test.png', 'image/png', new Uint8Array([1, 2, 3]))
    expect(id).toBe('drive-file123')
    const init = fetchMock.mock.calls[1][1] as RequestInit
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer access')
    expect(new TextDecoder().decode(init.body as Uint8Array)).toContain('"parents":["folder"]')
    expect(await photos.load(id)).toEqual({ bytes: new Uint8Array([1, 2, 3]), contentType: 'image/png' })
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('does not expose Drive files outside the photo folder', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'access', expires_in: 3600 }))
      .mockResolvedValueOnce(
        Response.json({ parents: ['another-folder'], mimeType: 'image/png', trashed: false }),
      )
    vi.stubGlobal('fetch', fetchMock)
    const photos = drivePhotos({
      clientId: 'id',
      clientSecret: 'secret',
      refreshToken: 'refresh',
      folderId: 'folder',
    })
    expect(await photos.load('drive-elsewhere')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not claim success when Google rejects the upload', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: 'access', expires_in: 3600 }))
        .mockResolvedValueOnce(new Response('', { status: 403 })),
    )
    const photos = drivePhotos({
      clientId: 'id',
      clientSecret: 'secret',
      refreshToken: 'refresh',
      folderId: 'folder',
    })
    await expect(photos.save('a.png', 'image/png', new Uint8Array([1]))).rejects.toThrow()
  })
})
