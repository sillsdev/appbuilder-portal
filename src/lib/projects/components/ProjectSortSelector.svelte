<script lang="ts">
  import Dropdown, { type DropdownClasses } from '$lib/components/Dropdown.svelte';
  import { Icons } from '$lib/icons';
  import IconContainer from '$lib/icons/IconContainer.svelte';
  import { m } from '$lib/paraglide/messages';
  import { type ProjectSortField, type SortDirection, projectSortFields } from '$lib/projects/sort';

  interface Props {
    sort: ProjectSortField;
    sortDir: SortDirection;
    /** called with the new field and direction whenever either changes */
    onchange: (sort: ProjectSortField, sortDir: SortDirection) => void;
    class?: DropdownClasses;
  }

  let { sort, sortDir, onchange, class: classes = {} }: Props = $props();

  const labels: Record<ProjectSortField, () => string> = {
    name: m.projectTable_project,
    language: m.projectTable_language,
    owner: m.projectTable_owner,
    group: m.projectTable_group,
    dateActive: m.projectTable_activeSince,
    dateUpdated: m.projectTable_updatedOn,
    dateBuilt: m.projectTable_buildDate,
    appBuilderVersion: m.projectTable_appBuilderVersion
  };

  /** Describe the direction, in words and icon, in terms that fit the field */
  function direction(field: ProjectSortField, dir: SortDirection) {
    const asc = dir === 'asc';
    switch (field) {
      case 'dateActive':
      case 'dateUpdated':
      case 'dateBuilt':
        return asc
          ? { label: m.sort_oldestFirst(), icon: Icons.SortUp }
          : { label: m.sort_newestFirst(), icon: Icons.SortDown };
      case 'appBuilderVersion':
        return asc
          ? { label: m.sort_lowestFirst(), icon: Icons.SortUp }
          : { label: m.sort_highestFirst(), icon: Icons.SortDown };
      default:
        return asc
          ? { label: m.sort_aToZ(), icon: Icons.SortAsc }
          : { label: m.sort_zToA(), icon: Icons.SortDesc };
    }
  }

  const current = $derived(direction(sort, sortDir));

  let open = $state(false);

  function select(field: ProjectSortField) {
    open = false;
    if (field !== sort) onchange(field, sortDir);
  }
</script>

<div class="flex flex-row items-center gap-1 w-full md:w-auto">
  <Dropdown
    class={{
      dropdown: ['w-full', classes.dropdown],
      label: ['w-full input cursor-auto', classes.label],
      content: ['overflow-y-auto w-auto', classes.content]
    }}
    bind:open
  >
    {#snippet label()}
      <div class="flex flex-row items-center gap-1 w-full" title={m.sort_label()}>
        <span class="grow text-left text-nowrap">
          <span class="opacity-70">{m.sort_label()}:</span>
          {labels[sort]()}
        </span>
        <IconContainer icon={Icons.Dropdown} width={20} />
      </div>
    {/snippet}
    {#snippet content()}
      <ul class="menu menu-sm gap-1 p-2">
        {#each projectSortFields as field}
          <li class="w-full">
            <div
              class={[
                'btn flex-nowrap justify-start pl-2 pr-1',
                field === sort ? 'btn-secondary' : 'btn-ghost'
              ]}
              onclick={() => select(field)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  // the enclosing form submits on Enter; the selection already does that
                  e.stopPropagation();
                  select(field);
                }
              }}
              role="button"
              tabindex="0"
            >
              <span class="grow text-left text-nowrap">{labels[field]()}</span>
            </div>
          </li>
        {/each}
      </ul>
    {/snippet}
  </Dropdown>
  <button
    type="button"
    class="btn btn-outline btn-square"
    title={current.label}
    aria-label={current.label}
    onclick={() => onchange(sort, sortDir === 'asc' ? 'desc' : 'asc')}
    onkeydown={(e) => {
      // keep Enter from also submitting the enclosing form with the old direction;
      // the native click still fires and applies the change
      if (e.key === 'Enter') e.stopPropagation();
    }}
  >
    <IconContainer icon={current.icon} width={20} />
  </button>
</div>
