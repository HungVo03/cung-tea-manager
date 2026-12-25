import { afterEach, describe, expect, it, vi } from 'vitest'
import { driveBackup, drivePhotos } from '../apps/api/src/infrastructure/drive-photos'
import { seed } from '../apps/api/src/seed'

afterEach(() => vi.unstubAllGlobals())

describe('Google Drive photo storage', () => {
  it('stores menu images in the selected folder with a distinct identifier', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'access', expires_in: 3600 }))
      .mockResolvedValueOnce(Response.json({ id: 'photo123' }))
      .mockResolvedValueOnce(Response.json({ parents: ['wrong-folder'], mimeType: 'image/jpeg' }))
    vi.stubGlobal('fetch', fetchMock)
    const photos = drivePhotos({ clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh', folderId: 'menu-folder' }, 'menu-drive-')
    const id = await photos.save('menu.jpg', 'image/jpeg', new Uint8Array([1, 2, 3]))
    expect(id).toBe('menu-drive-photo123')
    expect(new TextDecoder().decode(fetchMock.mock.calls[1][1].body)).toContain('"parents":["menu-folder"]')
    expect(await photos.load(id)).toBeNull()
  })
  it('only deletes an image within the configured folder and tolerates an absent image', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'access', expires_in: 3600 }))
      .mockResolvedValueOnce(Response.json({ parents: ['other-folder'], mimeType: 'image/png' }))
      .mockResolvedValueOnce(Response.json({ parents: ['folder'], mimeType: 'image/png' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
    vi.stubGlobal('fetch', fetchMock)
    const photos = drivePhotos({
      clientId: 'id',
      clientSecret: 'secret',
      refreshToken: 'refresh',
      folderId: 'folder',
    })
    await expect(photos.remove('drive-elsewhere')).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await photos.remove('drive-allowed')
    expect(fetchMock.mock.calls[3][1]).toMatchObject({ method: 'DELETE' })
    await expect(photos.remove('drive-missing')).resolves.toBeUndefined()
  })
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

describe('Google Drive daily DB backup', () => {
  it('uploads dated JSON backup without device tokens when missing', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'access', expires_in: 3600 }))
      .mockResolvedValueOnce(Response.json({ files: [] }))
      .mockResolvedValueOnce(Response.json({ id: 'backup123' }))
    vi.stubGlobal('fetch', fetchMock)
    const db = seed()
    db.Devices.push({
      id: 'd1',
      employeeId: db.Employees[0].id,
      label: 'Chrome',
      token: 'secret-push-token',
      active: true,
      version: 1,
      createdAt: '2026-12-08T00:00:00.000Z',
      updatedAt: '2026-12-08T00:00:00.000Z',
    })
    const backup = driveBackup({
      clientId: 'id',
      clientSecret: 'secret',
      refreshToken: 'refresh',
      folderId: 'backup-folder',
    })
    await backup.save(db, '2026-12-08')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    const init = fetchMock.mock.calls[2][1] as RequestInit
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer access')
    expect(String(init.body)).toContain('"name":"cung-tea-2026-12-08.json"')
    expect(String(init.body)).toContain('"parents":["backup-folder"]')
    expect(String(init.body)).toContain('"Devices":[]')
    expect(String(init.body)).not.toContain('secret-push-token')
  })

  it('skips upload when dated backup already exists in Drive folder', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'access', expires_in: 3600 }))
      .mockResolvedValueOnce(Response.json({ files: [{ id: 'existing-id' }] }))
    vi.stubGlobal('fetch', fetchMock)
    const backup = driveBackup({
      clientId: 'id',
      clientSecret: 'secret',
      refreshToken: 'refresh',
      folderId: 'backup-folder',
    })
    await backup.save(seed(), '2026-12-08')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('throws when Drive rejects backup upload', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: 'access', expires_in: 3600 }))
        .mockResolvedValueOnce(Response.json({ files: [] }))
        .mockResolvedValueOnce(new Response('', { status: 403 })),
    )
    const backup = driveBackup({
      clientId: 'id',
      clientSecret: 'secret',
      refreshToken: 'refresh',
      folderId: 'backup-folder',
    })
    await expect(backup.save(seed(), '2026-12-08')).rejects.toThrow()
  })
})
