<script lang="ts">
  import type { FormResult } from 'sveltekit-superforms';
  import { superForm } from 'sveltekit-superforms';
  import type { PageData, RouteParams } from './$types';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import BlockIfJobsUnavailable from '$lib/components/BlockIfJobsUnavailable.svelte';
  import Pagination from '$lib/components/Pagination.svelte';
  import SearchBar, { focusSearchBar } from '$lib/components/SearchBar.svelte';
  import Tooltip from '$lib/components/Tooltip.svelte';
  import CancelButton from '$lib/components/settings/CancelButton.svelte';
  import { Icons, getActionIcon, getProductIcon } from '$lib/icons';
  import IconContainer from '$lib/icons/IconContainer.svelte';
  import { m } from '$lib/paraglide/messages';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import { RoleId } from '$lib/prisma';
  import { ProductActionType } from '$lib/products';
  import type { ProjectForAction, PrunedProject } from '$lib/projects';
  import { canArchive, canClaimProject, canReactivate } from '$lib/projects';
  import AppTypeSelector from '$lib/projects/components/AppTypeSelector.svelte';
  import ProjectActionMenu from '$lib/projects/components/ProjectActionMenu.svelte';
  import ProjectCard from '$lib/projects/components/ProjectCard.svelte';
  import ProjectFilterSelector from '$lib/projects/components/ProjectFilterSelector.svelte';
  import ProjectSortSelector from '$lib/projects/components/ProjectSortSelector.svelte';
  import { sortPageForDisplay } from '$lib/projects/sort';
  import { orgActive } from '$lib/stores';
  import { toast } from '$lib/utils';
  import { selectGotoFromOrg, setOrgFromParams } from '$lib/utils/goto-org';
  import { isAdminForOrg, isSuperAdmin } from '$lib/utils/roles';
  import { byName, byString } from '$lib/utils/sorting';
  import type { ProductType } from '$lib/workflowTypes';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();
  let projects = $state(data.projects);
  let count = $state(data.count);
  /** the sort that produced `projects`, which may lag the form while a request is in flight */
  let shownSort = $state({ sort: data.pageForm.data.sort, sortDir: data.pageForm.data.sortDir });

  const {
    form: pageForm,
    enhance: pageEnhance,
    submit: pageSubmit
  } = superForm(data.pageForm, {
    dataType: 'json',
    resetForm: false,
    invalidateAll: false,
    onChange(event) {
      if (
        !(
          event.paths.includes('langCode') ||
          event.paths.includes('search') ||
          // handle organization change solely through routing
          event.paths.includes('organizationId')
        )
      ) {
        pageSubmit();
      }
    },
    onUpdate(event) {
      const returnedData = event.result.data as FormResult<{
        query: { data: PrunedProject[]; count: number };
      }>;
      if (event.form.valid && returnedData.query) {
        projects = returnedData.query.data;
        count = returnedData.query.count;
        shownSort = { sort: event.form.data.sort, sortDir: event.form.data.sortDir };
      }
    },
    onUpdated() {
      if ($pageForm.search) {
        focusSearchBar();
      }
    }
  });

  const {
    form: actionForm,
    enhance: actionEnhance,
    submit: actionSubmit
  } = superForm(data.actionForm, {
    dataType: 'json',
    invalidateAll: false,
    onChange: (event) => {
      if (
        event.paths.includes('operation') &&
        $actionForm.operation &&
        $actionForm.projects.length
      ) {
        actionSubmit();
      }
      if (event.paths.includes('projects')) {
        $actionForm.projectId = null;
      }
    },
    onError: ({ result }) => {
      if (result.status === 503) {
        toast('error', m.system_unavailable());
      }
    },
    onUpdated: ({ form }) => {
      if (form.data.operation === 'archive' || form.data.operation === 'reactivate') {
        pageSubmit();
      }
    }
  });

  type ProductForAction = {
    Id: string;
    ProductDefinitionId: number;
    ProductDefinitionName: string | null;
    Type: ProductType;
    CanRebuild: boolean;
    CanRepublish: boolean;
  };
  let selectedProjects: (ProjectForAction & { Products: ProductForAction[] })[] = $derived(
    projects.filter((p) => $actionForm.projects.includes(p.Id))
  );
  /** For selecting products for bulk rebuild/republish */
  let productSelectModal: HTMLDialogElement | undefined = $state(undefined);
  let selectedProducts: ProductForAction[] = $state([]);

  afterNavigate((navigation) => {
    // tried workaround with $effect: https://github.com/sveltejs/kit/issues/11116#issuecomment-2574727891
    // this way worked much better for our use case
    projects = data.projects;
    count = data.count;
    shownSort = { sort: data.pageForm.data.sort, sortDir: data.pageForm.data.sortDir };
  });

  $effect(() => {
    if (
      !selectGotoFromOrg(
        !!$orgActive,
        `/projects/${page.params.filter}/${$orgActive}`,
        `/projects/${page.params.filter}`
      )
    ) {
      setOrgFromParams($orgActive, page.params.orgId);
    }
  });

  let canArchiveSelected = $derived(
    selectedProjects.every((p) => canArchive(p, data.session.user))
  );
  let canReactivateSelected = $derived(
    selectedProjects.every((p) => canReactivate(p, data.session.user))
  );

  const {
    form: productForm,
    enhance: productEnhance,
    submit: productSubmit
  } = superForm(data.productForm, {
    resetForm: false,
    invalidateAll: false,
    dataType: 'json',
    onChange(event) {
      if (event.paths.includes('operation')) {
        productSubmit();
        productSelectModal?.close();
      }
    },
    onError: ({ result }) => {
      if (result.status === 503) {
        toast('error', m.system_unavailable());
      }
    }
  });
  $effect(() => {
    $productForm.products = selectedProducts.map((p) => p.Id);
  });

  const mobileSizing = 'w-full md:w-auto';

  const allOrgIds = $derived(data.organizations.map((o) => o.Id));

  const canModifyProjects = $derived(
    isSuperAdmin(data.session.user.roles) ||
      ($orgActive ? [$orgActive] : allOrgIds).every(
        (orgId) =>
          isAdminForOrg(orgId, data.session?.user.roles) ||
          data.session?.user.roles.some(([o, r]) => r === RoleId.AppBuilder && o === orgId)
      )
  );
</script>

<div class="w-full max-w-6xl mx-auto relative px-2">
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <form
    method="POST"
    action="?/page"
    use:pageEnhance
    onkeydown={(event) => {
      if (event.key === 'Enter') pageSubmit();
    }}
  >
    <!-- on wide screens keep one row: the search bar shrinks rather than the controls wrapping -->
    <div
      class="flex flex-row place-content-between items-center w-full pt-4 flex-wrap lg:flex-nowrap"
    >
      <div class="mx-4 lg:mr-0 lg:shrink-0 {mobileSizing}">
        <ProjectFilterSelector
          filter={(page.params as RouteParams).filter}
          class={{ dropdown: mobileSizing, label: mobileSizing }}
        />
      </div>
      <div
        class="flex flex-row flex-wrap md:flex-nowrap place-content-end items-center mx-4 gap-1 lg:min-w-0 {mobileSizing}"
      >
        <ProjectSortSelector
          sort={$pageForm.sort}
          sortDir={$pageForm.sortDir}
          onchange={(sort, sortDir) => {
            // one store update, so onChange submits once; restart at the first page
            pageForm.update((f) => ({ ...f, sort, sortDir, page: { ...f.page, page: 0 } }));
          }}
          class={{ dropdown: 'md:w-auto!' }}
        />
        <AppTypeSelector
          types={data.appTypes}
          bind:value={$pageForm.appType}
          allowNull
          class={{ dropdown: 'md:w-auto!' }}
        />
        <Tooltip class="tooltip-bottom lg:min-w-32 lg:shrink {mobileSizing}">
          <div class="tooltip-content text-left">
            <!-- eslint-disable-next-line svelte/no-at-html-tags -->
            {@html m.directory_searchHelp()}
          </div>
          <SearchBar bind:value={$pageForm.search} requestSubmit={pageSubmit} />
        </Tooltip>
      </div>
    </div>
  </form>
  {#if canModifyProjects}
    <div class="w-full flex flex-row flex-wrap place-content-between gap-1 mt-4">
      <form
        class="flex flex-row flex-wrap {mobileSizing} gap-1 mx-4"
        method="POST"
        action="?/projectAction"
        use:actionEnhance
      >
        <input type="hidden" name="projectId" value={null} />
        {#if data.allowActions && (canArchiveSelected || !selectedProjects.length)}
          <BlockIfJobsUnavailable class="btn btn-outline {mobileSizing}">
            {#snippet altContent()}
              <IconContainer icon={Icons.Archive} width={20} />
              {m.common_archive()}
            {/snippet}
            <label
              class="btn btn-outline {mobileSizing}"
              class:btn-disabled={!(canArchiveSelected && selectedProjects.length)}
            >
              {@render altContent()}
              <input
                class="hidden"
                type="radio"
                bind:group={$actionForm.operation}
                value="archive"
                disabled={!(canArchiveSelected && selectedProjects.length)}
              />
            </label>
          </BlockIfJobsUnavailable>
        {/if}
        {#if data.allowReactivate && (canReactivateSelected || !selectedProjects.length)}
          <BlockIfJobsUnavailable class="btn btn-outline {mobileSizing}">
            {#snippet altContent()}
              <IconContainer icon={Icons.ReactivateProject} width={20} />
              {m.common_reactivate()}
            {/snippet}
            <label
              class="btn btn-outline {mobileSizing}"
              class:btn-disabled={!(canReactivateSelected && selectedProjects.length)}
            >
              {@render altContent()}
              <input
                class="hidden"
                type="radio"
                bind:group={$actionForm.operation}
                value="reactivate"
                disabled={!(canReactivateSelected && selectedProjects.length)}
              />
            </label>
          </BlockIfJobsUnavailable>
        {/if}
        {#if data.allowActions && (canArchiveSelected || !selectedProjects.length)}
          <BlockIfJobsUnavailable class="btn btn-outline {mobileSizing}">
            {#snippet altContent()}
              <IconContainer icon={getActionIcon(ProductActionType.Rebuild)} width={20} />
              {m.common_rebuild()}
            {/snippet}
            <button
              type="button"
              class="btn btn-outline {mobileSizing}"
              disabled={!(canArchiveSelected && selectedProjects.length)}
              onclick={() => productSelectModal?.showModal()}
            >
              {@render altContent()}
            </button>
          </BlockIfJobsUnavailable>
        {/if}
      </form>
      <dialog bind:this={productSelectModal} class="modal">
        <form class="modal-box" action="?/productAction" method="POST" use:productEnhance>
          <div class="items-center text-center">
            <div class="flex flex-row">
              <h2 class="text-lg font-bold grow">{m.projects_bulk_buildModal_title()}</h2>
              <button
                class="btn btn-ghost"
                type="button"
                onclick={() => {
                  productSelectModal?.close();
                }}
                title={m.common_close()}
              >
                <IconContainer icon={Icons.Close} width={36} class="opacity-80" />
              </button>
            </div>
            <hr />
            <div class="flex flex-col pt-1 space-y-1">
              {#each selectedProjects.toSorted((a, b) => byName(a, b, getLocale())) as project}
                {@const products = project.Products?.filter((p) => p.CanRebuild || p.CanRepublish)}
                <div class="p-2">
                  <h3>{project.Name}</h3>
                  {#if products?.length}
                    {#each products.toSorted( (a, b) => byString(a.ProductDefinitionName, b.ProductDefinitionName, getLocale()) ) as product}
                      <label
                        class="flex flex-col border border-secondary rounded text-left cursor-pointer"
                      >
                        <div class="flex flex-row flex-wrap bg-neutral-300 p-2 w-full text-black">
                          <input
                            type="checkbox"
                            class="checkbox checkbox-info"
                            bind:group={selectedProducts}
                            value={product}
                          />
                          <IconContainer icon={getProductIcon(product.Type)} width={24} />
                          {product.ProductDefinitionName}
                          <div class="basis-full h-0"></div>
                          {#if product.CanRebuild}
                            <div class="badge badge-info">{m.products_acts_rebuild()}</div>
                          {/if}
                          {#if product.CanRepublish}
                            <div class="badge badge-info">{m.products_acts_republish()}</div>
                          {/if}
                        </div>
                        <p class="p-2 text-sm text-neutral-400">
                          {data.productDefinitions.find(
                            (pd) => pd.Id === product.ProductDefinitionId
                          )?.Description}
                        </p>
                      </label>
                    {/each}
                  {:else}
                    {m.errors_invalidProjectSelection()}
                  {/if}
                </div>
              {/each}
            </div>
          </div>
          <div class="flex flex-row justify-end gap-2">
            <CancelButton resetForm onclick={() => productSelectModal?.close()} />
            <BlockIfJobsUnavailable class="btn btn-primary">
              {#snippet altContent()}
                {m.products_acts_rebuild()}
              {/snippet}
              <label
                class="btn btn-primary"
                class:btn-disabled={!(
                  selectedProducts.length && selectedProducts.every((p) => p.CanRebuild)
                )}
              >
                <IconContainer icon={getActionIcon(ProductActionType.Rebuild)} width={20} />
                {@render altContent()}
                <input
                  type="radio"
                  class="hidden"
                  bind:group={$productForm.operation}
                  value="rebuild"
                  disabled={!(
                    selectedProducts.length && selectedProducts.every((p) => p.CanRebuild)
                  )}
                />
              </label>
            </BlockIfJobsUnavailable>
            <BlockIfJobsUnavailable class="btn btn-primary">
              {#snippet altContent()}
                {m.products_acts_republish()}
              {/snippet}
              <label
                class="btn btn-primary"
                class:btn-disabled={!(
                  selectedProducts.length && selectedProducts.every((p) => p.CanRepublish)
                )}
              >
                <IconContainer icon={getActionIcon(ProductActionType.Republish)} width={20} />
                {@render altContent()}
                <input
                  type="radio"
                  class="hidden"
                  bind:group={$productForm.operation}
                  value="republish"
                  disabled={!(
                    selectedProducts.length && selectedProducts.every((p) => p.CanRepublish)
                  )}
                />
              </label>
            </BlockIfJobsUnavailable>
          </div>
        </form>
        <form method="dialog" class="modal-backdrop">
          <button>{m.common_close()}</button>
        </form>
      </dialog>
      <div class="flex flex-row flex-wrap gap-1 mx-4 {mobileSizing}">
        <BlockIfJobsUnavailable class="btn btn-outline {mobileSizing}">
          {#snippet altContent()}
            {m.projectImport_title()}
          {/snippet}
          <a
            class="btn btn-outline {mobileSizing}"
            href={localizeHref(`/projects/import/${$orgActive ?? ''}`)}
          >
            <IconContainer icon={Icons.Import} width={20} />
            {@render altContent()}
          </a>
        </BlockIfJobsUnavailable>
        <BlockIfJobsUnavailable class="btn btn-outline {mobileSizing}">
          {#snippet altContent()}
            {m.sidebar_addProject()}
          {/snippet}
          <a
            class="btn btn-outline {mobileSizing}"
            href={localizeHref(`/projects/new/${$orgActive ?? ''}`)}
          >
            <IconContainer icon={Icons.AddProject} width={20} />
            {@render altContent()}
          </a>
        </BlockIfJobsUnavailable>
      </div>
    </div>
  {/if}
  {#if projects.length > 0}
    <div class="w-full relative p-4">
      <!-- server sets the page; text sorts are re-ordered within it for the user's locale -->
      {#each sortPageForDisplay(projects, shownSort.sort, shownSort.sortDir, getLocale()) as project}
        <ProjectCard
          {project}
          search={$pageForm.search}
          showRebuildInfo={data.updatesAllowList === 'all' ||
            data.updatesAllowList.includes(project.OrganizationId)}
        >
          {#snippet select()}
            {#if canModifyProjects}
              <input
                type="checkbox"
                class="mr-2 checkbox checkbox-accent"
                bind:group={$actionForm.projects}
                value={project.Id}
              />
            {/if}
          {/snippet}
          {#snippet actions()}
            {#if canModifyProjects || canClaimProject(data.session.user, project.OwnerId, project.OrganizationId, project.GroupId, data.userGroups)}
              <ProjectActionMenu
                data={data.actionForm}
                {project}
                allowActions={data.allowActions}
                allowReactivate={data.allowReactivate}
                userGroups={data.userGroups}
                onUpdated={(operation) => {
                  if (operation === 'archive' || operation === 'reactivate') {
                    pageSubmit();
                  }
                }}
              />
            {/if}
          {/snippet}
        </ProjectCard>
      {/each}
    </div>
  {:else}
    <p class="m-8">{m.projectTable_empty()}</p>
  {/if}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <form
    method="POST"
    action="?/page"
    use:pageEnhance
    onkeydown={(event) => {
      if (event.key === 'Enter') pageSubmit();
    }}
  >
    <div class="w-full flex flex-row place-content-start p-4 space-between-4 flex-wrap gap-1">
      <Pagination bind:size={$pageForm.page.size} total={count} bind:page={$pageForm.page.page} />
    </div>
  </form>
</div>
