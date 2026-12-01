import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { DatabaseReads, DatabaseWrites } from '$lib/server/database';

export const POST: RequestHandler = async ({ params, locals }) => {
  locals.security.requireNothing();

  const supportData = await DatabaseReads.supportData.findUnique({
    where: { Id: params.requestGuid },
    select: { Id: true, DateUploaded: true }
  });
  if (!supportData) error(404, 'Support request not found');

  if (!supportData.DateUploaded) {
    await DatabaseWrites.supportData.updateMany({
      where: { Id: params.requestGuid, DateUploaded: null },
      data: { DateUploaded: new Date() }
    });
  }

  return new Response(null, { status: 204 });
};
