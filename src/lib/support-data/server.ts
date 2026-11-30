import type { Prisma } from '@prisma/client';
import { RoleId } from '$lib/prisma';
import type { Whitelist } from '$lib/valibot';

/** Message for the 403 error thrown when support data is not enabled for an org */
export const SUPPORT_DATA_DISABLED_MESSAGE = 'Support data is not enabled for this organization';

/** Whether support data is enabled for the org (or, with no org, for any org the user belongs to).
 *
 * Super admins are always enabled. Callers should throw a 403 (with `SUPPORT_DATA_DISABLED_MESSAGE`) when this is false.
 * @param sec Security object
 * @param allowlist orgs with support data enabled (`getSiteParam('users', 'org-show-support-agent')`)
 * @param orgId Id of specific organization
 */
export function isSupportDataEnabled(sec: Security, allowlist: Whitelist, orgId?: number) {
  if (sec.isSuperAdmin || allowlist === 'all') return true;
  return orgId !== undefined
    ? allowlist.includes(orgId)
    : sec.organizationMemberships.some((id) => allowlist.includes(id));
}

/** returns a Prisma filter for the support data requests that a user can see
 *
 * DOES NOT CHECK IF USER HAS ACCESS TO A SPECIFIC ORG (this needs to be checked externally with the security object)
 * @param sec Security object
 * @param allowlist orgs with support data enabled; non-super-admins only see requests from these orgs
 * @param orgId Id of specific organization
 */
export function filterSupportData(sec: Security, allowlist: Whitelist, orgId?: number) {
  return {
    OrganizationId: orgId,
    ...(sec.isSuperAdmin
      ? {}
      : {
          Organization: {
            ...(allowlist !== 'all' ? { Id: { in: allowlist } } : {}),
            UserRoles: {
              some: {
                UserId: sec.userId,
                RoleId: { in: [RoleId.OrgAdmin, RoleId.SupportAgent] }
              }
            }
          }
        })
  } satisfies Prisma.SupportDataWhereInput;
}

/** returns a Prisma filter for the organizations that a user can create or view support data for
 *
 * DOES NOT CHECK IF USER HAS ACCESS TO A SPECIFIC ORG (this needs to be checked externally with the security object)
 * @param sec Security object
 * @param allowlist orgs with support data enabled; only these orgs are included (for everyone, including super admins)
 * @param orgId Id of specific organization
 */
export function filterSupportDataOrgs(sec: Security, allowlist: Whitelist, orgId?: number) {
  return {
    Id: orgId ?? (allowlist !== 'all' ? { in: allowlist } : undefined),
    ...(sec.isSuperAdmin
      ? {}
      : {
          UserRoles: {
            some: {
              UserId: sec.userId,
              RoleId: { in: [RoleId.OrgAdmin, RoleId.SupportAgent] }
            }
          }
        })
  } satisfies Prisma.OrganizationsWhereInput;
}
