import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { BuildEngine } from '$lib/server/build-engine-api';
import { DatabaseReads, DatabaseWrites } from '$lib/server/database';

export const POST: RequestHandler = async ({ params, locals, request }) => {
  const use = request.headers.get('Use');
  if (use === 'Download') locals.security.requireApiToken();
  else locals.security.requireNothing();
  if (use !== 'Upload' && use !== 'Download') error(400, 'Use header must be Upload or Download');

  const supportData = await DatabaseReads.supportData.findUnique({
    where: { Id: params.requestGuid }
  });
  if (!supportData || (use === 'Upload' && supportData.DateUploaded)) {
    error(404, 'Support request not found');
  }
  if (use === 'Download') locals.security.requireSupportDataAccess(supportData.OrganizationId);

  const res = await BuildEngine.Requests.request(
    `support/${params.requestGuid}/token`,
    { type: 'query', organizationId: supportData.OrganizationId },
    { method: 'POST', body: { name: 'SupportData', ReadOnly: use === 'Download' } }
  );
  if (!res.ok) error(502, 'Could not get a token from BuildEngine');

  const token = await res.json;
  if (use === 'Upload') {
    await DatabaseWrites.supportData.update({
      where: { Id: params.requestGuid },
      data: { DateUploaded: new Date() }
    });
  }

  return json(token);
};
