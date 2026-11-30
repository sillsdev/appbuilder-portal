import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { DatabaseReads } from '$lib/server/database';
import { getSiteParam } from '$lib/site-params/server';
import {
  SUPPORT_DATA_DISABLED_MESSAGE,
  filterSupportData,
  isSupportDataEnabled
} from '$lib/support-data/server';

export const load: PageServerLoad = async (event) => {
  event.locals.security.requireSupportDataAccess();
  const security = event.locals.security;
  const allowlist = await getSiteParam('users', 'org-show-support-agent');

  const request = await DatabaseReads.supportData.findFirst({
    where: { Id: event.params.requestGuid, ...filterSupportData(security, allowlist) },
    include: {
      Organization: {
        select: {
          Id: true,
          Name: true
        }
      },
      Agent: {
        select: {
          Id: true,
          Name: true,
          Email: true
        }
      }
    }
  });

  if (!request) {
    throw error(404, 'Support data request not found');
  }
  security.requireSupportDataAccess(request.OrganizationId);
  if (!isSupportDataEnabled(security, allowlist, request.OrganizationId))
    error(403, SUPPORT_DATA_DISABLED_MESSAGE);

  return { request };
};
