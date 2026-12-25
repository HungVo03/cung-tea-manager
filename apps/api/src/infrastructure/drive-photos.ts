import type { Tables } from '../../../../packages/contracts/src/index.ts'

type DriveOAuthConfig = { clientId: string; clientSecret: string; refreshToken: string; folderId: string }

function driveToken(config: Pick<DriveOAuthConfig, 'clientId' | 'clientSecret' | 'refreshToken'>) {
  let bearer: { value: string; expires: number } | undefined
  return async () => {
    const now = Date.now()
    if (bearer && bearer.expires > now + 120_000) return bearer.value
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        refresh_token: config.refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: unknown }
      const known = ['invalid_client', 'invalid_grant', 'invalid_request', 'unauthorized_client', 'access_denied']
      const reason = typeof body.error === 'string' && known.includes(body.error) ? body.error : 'other'
      console.error('Drive OAuth failed', { status: response.status, reason })
      throw new Error('Không thể xác thực Google Drive.')
    }
    const data = (await response.json()) as { access_token?: string; expires_in?: number }
    if (!data.access_token || !data.expires_in)
      throw new Error('Phản hồi xác thực Google Drive không hợp lệ.')
    bearer = { value: data.access_token, expires: now + data.expires_in * 1000 }
    return bearer.value
  }
}

/** Private Drive image storage, authenticated as the folder owner. */
export function drivePhotos(config: DriveOAuthConfig, prefix = 'drive-') {
  const token = driveToken(config)
  return {
    async save(filename: string, contentType: string, bytes: Uint8Array) {
      const boundary = `cungtea-${crypto.randomUUID()}`
      const encoder = new TextEncoder()
      const head = encoder.encode(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: filename, parents: [config.folderId] })}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
      )
      const tail = encoder.encode(`\r\n--${boundary}--`)
      const body = new Uint8Array(head.length + bytes.length + tail.length)
      body.set(head)
      body.set(bytes, head.length)
      body.set(tail, head.length + bytes.length)
      const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${await token()}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
        signal: AbortSignal.timeout(12000),
      })
      if (!response.ok) throw new Error('Không thể tải ảnh lên Google Drive.')
      const data = (await response.json()) as { id?: string }
      if (!data.id) throw new Error('Google Drive không trả về mã ảnh.')
      return `${prefix}${data.id}`
    },
    async load(id: string) {
      const fileId = id.slice(prefix.length)
      const metadata = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=parents,mimeType,trashed`,
        { headers: { Authorization: `Bearer ${await token()}` }, signal: AbortSignal.timeout(12000) },
      )
      if (metadata.status === 404) return null
      if (!metadata.ok) {
        console.error('Drive photo metadata failed', { status: metadata.status })
        throw new Error('Không thể kiểm tra ảnh trên Google Drive.')
      }
      const info = (await metadata.json()) as { parents?: string[]; mimeType?: string; trashed?: boolean }
      if (info.trashed || !info.parents?.includes(config.folderId) || !info.mimeType?.startsWith('image/'))
        return null
      const response = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        {
          headers: { Authorization: `Bearer ${await token()}` },
          signal: AbortSignal.timeout(12000),
        },
      )
      if (response.status === 404) return null
      if (!response.ok) throw new Error('Không thể đọc ảnh từ Google Drive.')
      return {
        bytes: new Uint8Array(await response.arrayBuffer()),
        contentType: response.headers.get('Content-Type') ?? 'application/octet-stream',
      }
    },
    async remove(id: string) {
      const fileId = id.slice(prefix.length)
      const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`
      const headers = { Authorization: `Bearer ${await token()}` }
      const metadata = await fetch(`${url}?fields=parents,mimeType`, {
        headers,
        signal: AbortSignal.timeout(12000),
      })
      if (metadata.status === 404) return
      if (!metadata.ok) throw new Error('Không thể kiểm tra ảnh trên Google Drive.')
      const info = (await metadata.json()) as { parents?: string[]; mimeType?: string }
      if (!info.parents?.includes(config.folderId) || !info.mimeType?.startsWith('image/'))
        throw new Error('Tệp không nằm trong thư mục ảnh được cấu hình.')
      const response = await fetch(url, { method: 'DELETE', headers, signal: AbortSignal.timeout(12000) })
      if (!response.ok && response.status !== 404) throw new Error('Không thể xóa ảnh trên Google Drive.')
    },
  }
}

/** Daily JSON backup writer to the owner's Google Drive backup folder. */
export function driveBackup(config: DriveOAuthConfig) {
  const token = driveToken(config)
  return {
    async save(db: Tables, day: string) {
      const name = `cung-tea-${day}.json`
      const accessToken = await token()
      const query = new URLSearchParams({
        q: `trashed = false and name = '${name}' and '${config.folderId}' in parents`,
        fields: 'files(id)',
      })
      const existingResponse = await fetch(`https://www.googleapis.com/drive/v3/files?${query}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8000),
      })
      if (!existingResponse.ok) throw new Error('Không thể kiểm tra bản sao lưu trên Google Drive.')
      const existing = (await existingResponse.json()) as { files?: { id: string }[] }
      if (existing.files?.length) return
      const boundary = `cungtea-${crypto.randomUUID()}`
      const content = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [config.folderId] })}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({ ...db, Devices: [] })}\r\n--${boundary}--`
      const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: content,
        signal: AbortSignal.timeout(12000),
      })
      if (!response.ok) throw new Error('Không thể tạo bản sao lưu trên Google Drive.')
    },
  }
}
