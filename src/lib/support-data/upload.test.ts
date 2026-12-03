import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/server/database', () => ({
  DatabaseReads: {
    supportData: {
      findUnique: vi.fn()
    }
  },
  DatabaseWrites: {
    supportData: {
      updateMany: vi.fn()
    }
  }
}));

import { match as matchUuid } from '../../params/uuid';
import { POST } from '../../routes/(unauthenticated)/support-data/[requestGuid=uuid]/upload/+server';
import { DatabaseReads, DatabaseWrites } from '$lib/server/database';

const requestGuid = 'b98f451e-0c71-4b6f-9ea1-a9c1420e1cef';

function createEvent() {
  return {
    params: { requestGuid },
    locals: { security: { requireNothing: vi.fn() } },
    request: new Request(`http://localhost/support-data/${requestGuid}/upload`, {
      method: 'POST'
    })
  };
}

afterEach(() => {
  vi.resetAllMocks();
});

describe('POST /support-data/[requestGuid]/upload', () => {
  it('records the upload time and permits the public upload flow', async () => {
    vi.mocked(DatabaseReads.supportData.findUnique).mockResolvedValue({
      Id: requestGuid,
      DateUploaded: null
    } as never);
    vi.mocked(DatabaseWrites.supportData.updateMany).mockResolvedValue({ count: 1 } as never);
    const event = createEvent();

    const response = await POST(event as never);

    expect(event.locals.security.requireNothing).toHaveBeenCalledOnce();
    expect(DatabaseReads.supportData.findUnique).toHaveBeenCalledWith({
      where: { Id: requestGuid },
      select: { Id: true, DateUploaded: true }
    });
    expect(DatabaseWrites.supportData.updateMany).toHaveBeenCalledWith({
      where: { Id: requestGuid, DateUploaded: null },
      data: { DateUploaded: expect.any(Date) }
    });
    expect(response.status).toBe(204);
  });

  it('succeeds when another request has already recorded the upload time', async () => {
    vi.mocked(DatabaseReads.supportData.findUnique).mockResolvedValue({
      Id: requestGuid,
      DateUploaded: null
    } as never);
    vi.mocked(DatabaseWrites.supportData.updateMany).mockResolvedValue({ count: 0 } as never);

    const response = await POST(createEvent() as never);

    expect(response.status).toBe(204);
  });

  it('returns 404 when the request does not exist', async () => {
    vi.mocked(DatabaseReads.supportData.findUnique).mockResolvedValue(null);

    await expect(POST(createEvent() as never)).rejects.toMatchObject({ status: 404 });
    expect(DatabaseWrites.supportData.updateMany).not.toHaveBeenCalled();
  });

  it('does not replace an existing upload timestamp', async () => {
    const uploadedAt = new Date('2026-01-01T00:00:00Z');
    vi.mocked(DatabaseReads.supportData.findUnique).mockResolvedValue({
      Id: requestGuid,
      DateUploaded: uploadedAt
    } as never);

    const response = await POST(createEvent() as never);

    expect(DatabaseWrites.supportData.updateMany).not.toHaveBeenCalled();
    expect(response.status).toBe(204);
  });

  it('relies on the UUID route matcher to reject malformed GUIDs', () => {
    expect(matchUuid(requestGuid)).toBe(true);
    expect(matchUuid('not-a-guid')).toBe(false);
  });

  it('propagates unexpected database errors for the server error handler', async () => {
    const databaseError = new Error('database connection failed');
    vi.mocked(DatabaseReads.supportData.findUnique).mockRejectedValue(databaseError);

    await expect(POST(createEvent() as never)).rejects.toBe(databaseError);
  });
});
