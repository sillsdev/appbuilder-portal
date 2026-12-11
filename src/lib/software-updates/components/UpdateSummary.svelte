<script lang="ts">
  import type { Prisma } from '@prisma/client';
  import type { Snippet } from 'svelte';
  import type { SvelteSet } from 'svelte/reactivity';
  import DataDisplayBox from '$lib/components/settings/DataDisplayBox.svelte';
  import { getAppIcon, getProductIcon } from '$lib/icons';
  import IconContainer from '$lib/icons/IconContainer.svelte';
  import { m } from '$lib/paraglide/messages';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import TaskComment from '$lib/products/components/TaskComment.svelte';
  import type { UpdateSummaryData } from '$lib/software-updates';
  import { byName, byString } from '$lib/utils/sorting';
  import { getTimeDateString } from '$lib/utils/time';
  import { WorkflowState } from '$lib/workflowTypes';

  interface Props {
    update: UpdateSummaryData;
    presentAppTypes: Prisma.ApplicationTypesGetPayload<{
      select: { Id: true; Description: true };
    }>[];
    productTypes: Map<
      number,
      Prisma.ProductDefinitionsGetPayload<{
        select: { Name: true; Workflow: { select: { ProductType: true } } };
      }>
    >;
    actions?: Snippet;
    /**
     * When provided, each product gets a checkbox to include or exclude it.
     * Excluded products stay listed (dimmed) so they can be included again.
     */
    excludedProductIds?: SvelteSet<string>;
  }

  let { update, presentAppTypes, productTypes, actions, excludedProductIds }: Props = $props();

  const projects = $derived(update.Organizations.flatMap((o) => o.Projects));

  // Projects with at least one product that will be updated
  const includedProjectCount = $derived(
    excludedProductIds
      ? projects.filter((pj) => pj.Products.some((p) => !excludedProductIds.has(p.Id))).length
      : projects.length
  );

  const locale = $derived(getLocale());

  type VersionType = {
    ApplicationTypeId: number;
    Versions: string[];
    Description: string;
  };

  const appVersions = $derived(
    new Map<number, VersionType>(
      presentAppTypes.map((at) => [
        at.Id,
        {
          ApplicationTypeId: at.Id,
          Versions: Array.from(
            new Set(
              projects
                .filter((p) => p.TypeId === at.Id)
                .flatMap((p) => p.Products.map((p) => p.Version ?? ''))
                .filter((v) => !!v)
            )
          ),
          Description: at.Description ?? ''
        }
      ])
    )
  );

  const allVersions = $derived(
    Array.from(new Set(Array.from(appVersions.values()).flatMap((v) => v.Versions))).join(', ')
  );
</script>

<DataDisplayBox
  class="mx-0!"
  fields={[
    {
      key: 'softwareUpdate_initiatedBy',
      value: update.InitiatedBy.Name
    },
    {
      key: 'common_projects',
      value: includedProjectCount,
      faint: !includedProjectCount
    },
    {
      key: 'products_title',
      value: update._count.UpdatedProducts,
      faint: !update._count.UpdatedProducts
    },
    {
      key: 'softwareUpdate_targetVersions',
      snippet: versions,
      args: {
        list: Array.from(appVersions.values()).sort((a, b) =>
          byString(a.Description, b.Description, locale)
        ),
        classes: 'indent-0'
      },
      faint: !appVersions.size
    }
  ]}
>
  {#snippet title()}
    {@const { Completed: complete = 0, Failed: failed = 0, UpdatedProducts: total } = update._count}
    {@const left = total - (complete + failed)}
    <span class="flex flex-col w-full">
      <span class="flex flex-row">
        <h3 class="grow">
          {#if update.DateCreated}
            [{allVersions}] {getTimeDateString(update.DateCreated)}
          {:else}
            {m.softwareUpdate_summary()}
          {/if}
        </h3>
        {#if actions}
          {@render actions?.()}
        {:else}
          <span class="p-2">
            <b>{m.softwareUpdate_completed()}:</b>
            {getTimeDateString(update.DateCompleted)}
          </span>
        {/if}
      </span>
      <span class="flex flex-row my-2">
        <span
          class="join grow rounded-lg text-sm mr-2 my-1 border border-secondary gap-0.5 bg-secondary"
        >
          {@render progress(
            complete,
            total,
            'bg-success text-success-content',
            !!complete,
            !(failed || left)
          )}
          {@render progress(failed, total, 'bg-error text-error-content', !complete, !left)}
          {@render progress(
            total ? left : 1,
            total,
            'bg-base-300 text-base-content',
            !(complete || failed),
            !!(total ? left : true)
          )}
        </span>
        {m.common_total({ total })}
      </span>
    </span>
  {/snippet}
  {#if update.Comment}
    <div class="text-sm opacity-75 pt-1">
      <TaskComment comment={update.Comment} />
    </div>
  {/if}
  <details
    class={[
      'collapse',
      update.Organizations.length ? 'collapse-arrow' : 'opacity-40 pointer-events-none'
    ]}
  >
    <summary class="collapse-title font-bold pl-0 py-1">
      {#if update.Organizations.length}
        {m.org_title()}
        ({update.Organizations.length})
      {/if}
    </summary>
    <div class="collapse-content flex flex-col gap-y-2 px-0">
      {#each update.Organizations.toSorted((a, b) => byName(a, b, locale)) as org}
        <DataDisplayBox
          class="border-base-content/25! m-0!"
          title={org.Name}
          fields={[
            {
              key: 'softwareUpdate_targetVersions',
              snippet: versions,
              args: {
                list: org.Versions.map((v) => ({
                  ...v,
                  Description: appVersions.get(v.ApplicationTypeId)?.Description ?? ''
                })).sort((a, b) => byString(a.Description, b.Description, locale)),
                classes: 'pl-2 indent-0'
              }
            }
          ]}
        >
          <details class="collapse collapse-arrow rounded-none">
            <summary class="collapse-title font-semibold pl-0 py-0">
              {m.common_projects()} ({org.Projects.length})
            </summary>
            <div class="collapse-content flex flex-col gap-y-2 p-0!">
              {#each org.Projects.toSorted((a, b) => byName(a, b, locale)) as project}
                <div class="flex flex-row border border-base-content/25 p-2 rounded-md">
                  <div class="relative w-full">
                    <a
                      href={localizeHref(`/projects/${project.Id}`)}
                      class="link flex flex-row gap-x-1"
                    >
                      {project.Name}
                      <IconContainer icon={getAppIcon(project.TypeId)} width={20} />
                    </a>
                    <ul>
                      {#each project.Products.toSorted( (a, b) => byName(productTypes.get(a.ProductDefinitionId), productTypes.get(b.ProductDefinitionId), locale) ) as product}
                        {@const pd = productTypes.get(product.ProductDefinitionId)}
                        {@const excluded = !!excludedProductIds?.has(product.Id)}
                        <li
                          class={[
                            'flex flex-row flex-wrap items-center gap-x-1',
                            excluded && 'opacity-50 line-through'
                          ]}
                        >
                          {#if excludedProductIds}
                            <input
                              type="checkbox"
                              class="checkbox checkbox-accent checkbox-xs"
                              checked={!excluded}
                              title={m.softwareUpdate_includeProduct()}
                              aria-label={m.softwareUpdate_includeProduct()}
                              onchange={(e) => {
                                if (e.currentTarget.checked) {
                                  excludedProductIds.delete(product.Id);
                                } else {
                                  excludedProductIds.add(product.Id);
                                }
                              }}
                            />
                          {/if}
                          {#if product.Status}
                            <span
                              class={[
                                'badge badge-sm font-bold',
                                product.DateCompleted
                                  ? product.Status === WorkflowState.Published
                                    ? 'badge-success'
                                    : 'badge-error'
                                  : 'badge-secondary'
                              ]}
                            >
                              {product.Status}
                            </span>
                          {/if}
                          <IconContainer
                            icon={getProductIcon(pd?.Workflow.ProductType ?? 0)}
                            width={30}
                          />
                          <a
                            class="hover:underline"
                            href={localizeHref(`/projects/${project.Id}#${product.Id}`)}
                          >
                            {pd?.Name}
                          </a>
                          {product.PreviousVersion} &rarr; {product.Version}
                          {#if product.DateCompleted}
                            ({getTimeDateString(product.DateCompleted)})
                          {/if}
                        </li>
                      {/each}
                    </ul>
                  </div>
                </div>
              {/each}
            </div>
          </details>
        </DataDisplayBox>
      {/each}
    </div>
  </details>
</DataDisplayBox>

{#snippet versions(args: { list: VersionType[]; classes?: string })}
  <ul class={['pt-1', args.classes]}>
    {#each args.list as version}
      <li class="flex flex-row gap-x-1">
        <IconContainer icon={getAppIcon(version.ApplicationTypeId)} width={20} />
        {version?.Description}
        ({version.Versions.join(', ')})
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet progress(value: number, total: number, classes: string, first = false, last = false)}
  {#if value}
    <span
      class={[
        'min-w-fit px-1 text-xs text-center',
        classes,
        first && 'rounded-l-lg',
        last && 'rounded-r-lg'
      ]}
      style="width: {(100 * value) / (total || 1)}%;"
    >
      {total ? value : value - 1}
    </span>
  {/if}
{/snippet}
