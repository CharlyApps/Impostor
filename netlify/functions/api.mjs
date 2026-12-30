import { getStore } from '@netlify/blobs';
import { handleApiRequest } from '../../shared/apiHandler.js';

function createNetlifyBlobStore() {
  const store = getStore({ name: 'impostor-rooms', consistency: 'strong' });
  return {
    async getRoom(code) {
      const res = await store.getWithMetadata(code, { type: 'json' });
      if (!res || !res.data) return null;
      return { room: res.data, etag: res.etag || 'init' };
    },
    async createRoom(code, room) {
      const res = await store.setJSON(code, room, { onlyIfNew: true });
      if (res.modified) return { ok: true, etag: res.etag };
      const existing = await store.getWithMetadata(code, { type: 'json' });
      if (
        existing?.data &&
        existing.etag &&
        Date.now() - (existing.data.updatedAt || 0) > 24 * 60 * 60 * 1000
      ) {
        const overwrite = await store.setJSON(code, room, { onlyIfMatch: existing.etag });
        return { ok: overwrite.modified, etag: overwrite.etag };
      }
      return { ok: false };
    },
    async saveRoom(code, room, etag) {
      const res = await store.setJSON(code, room, { onlyIfMatch: etag });
      return { ok: res.modified, etag: res.etag };
    },
  };
}

export default async (request) => {
  return handleApiRequest(request, createNetlifyBlobStore());
};

export const config = {
  path: ['/api', '/api/*'],
};
