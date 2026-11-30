import { error, redirect } from '@sveltejs/kit';
import { fail, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters';
import * as v from 'valibot';
import type { Actions, PageServerLoad } from './$types';
import { localizeHref } from '$lib/paraglide/runtime';
import { DatabaseReads, DatabaseWrites } from '$lib/server/database';
import { getSiteParam } from '$lib/site-params/server';
import { supportDataFields } from '$lib/support-data';
import {
  SUPPORT_DATA_DISABLED_MESSAGE,
  filterSupportDataOrgs,
  isSupportDataEnabled
} from '$lib/support-data/server';
import { idSchema } from '$lib/valibot';

const newSupportDataSchema = v.object({
  organizationId: idSchema,
  ...supportDataFields
});

export const load: PageServerLoad = async ({ locals, params }) => {
  const orgId = params.orgId ? Number(params.orgId) : undefined;
  locals.security.requireSupportDataAccess(orgId);
  const security = locals.security;
  const allowlist = await getSiteParam('users', 'org-show-support-agent');
  if (!isSupportDataEnabled(security, allowlist, orgId)) error(403, SUPPORT_DATA_DISABLED_MESSAGE);
  const organizations = await DatabaseReads.organizations.findMany({
    where: filterSupportDataOrgs(security, allowlist),
    select: {
      Id: true,
      Name: true
    },
    orderBy: { Name: 'asc' }
  });
  return {
    organizations,
    orgId,
    form: await superValidate(
      orgId ? { organizationId: orgId } : undefined,
      valibot(newSupportDataSchema)
    )
  };
};

export const actions: Actions = {
  default: async ({ request, locals }) => {
    locals.security.requireSupportDataAccess();
    const form = await superValidate(request, valibot(newSupportDataSchema));
    if (!form.valid) return fail(400, { form, ok: false });
    locals.security.requireSupportDataAccess(form.data.organizationId);
    const allowlist = await getSiteParam('users', 'org-show-support-agent');
    if (!isSupportDataEnabled(locals.security, allowlist, form.data.organizationId))
      error(403, SUPPORT_DATA_DISABLED_MESSAGE);

    const created = await DatabaseWrites.supportData.create({
      data: {
        Name: form.data.name,
        Description: form.data.description || null,
        TicketUrl: form.data.ticketUrl || null,
        AgentId: locals.security.userId,
        OrganizationId: form.data.organizationId
      }
    });

    return redirect(303, localizeHref(`/support-data/${created.Id}`));
  }
};
