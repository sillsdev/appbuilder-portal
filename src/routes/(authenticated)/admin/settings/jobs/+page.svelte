<script lang="ts">
  import type { JobProgress, JobState } from 'bullmq';
  import { superForm } from 'sveltekit-superforms';
  import type { ActionData, PageData } from './$types';
  import { JobType, QueueName } from '$lib/bullmq';
  import DataDisplayBox from '$lib/components/settings/DataDisplayBox.svelte';
  import LabeledFormInput from '$lib/components/settings/LabeledFormInput.svelte';
  import SelectWithIcon from '$lib/components/settings/SelectWithIcon.svelte';
  import SubmitButton from '$lib/components/settings/SubmitButton.svelte';
  import { Icons } from '$lib/icons';
  import { m } from '$lib/paraglide/messages';
  import { toast } from '$lib/utils';
  import { getRelativeTimeValue } from '$lib/utils/time';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();

  type Job = {
    name: string;
    status: JobState | 'unknown';
    data: Record<string, unknown>;
    created: number;
    started?: number;
    progress: JobProgress;
  };

  let currentJob: Job | null = $state(null);

  let hasResults = $state(false);

  const { form, enhance } = superForm(data.form, {
    dataType: 'json',
    resetForm: false,
    onUpdate({ form, result }) {
      hasResults = true;
      if (form.valid && result.type === 'success') {
        const query = (result.data as ActionData)?.query;
        if (query) {
          if ('cancelled' in query) {
            if (query.cancelled) {
              toast(
                'success',
                m.models_updateSuccess({ name: `${form.data.queue} #${form.data.jobId}` })
              );
              hasResults = false;
              currentJob = null;
            } else {
              toast('error', m.errors_generic({ errorMessage: '' }));
            }
          } else {
            currentJob = query;
          }
        } else {
          currentJob = null;
        }
      } else if (result.status === 404) {
        currentJob = null;
      } else {
        toast('error', m.errors_generic({ errorMessage: '' }));
      }
    }
  });
</script>

<h3 class="pl-4">{m.sidebar_jobAdministration()}</h3>

<form class="m-4" method="post" action="" use:enhance>
  <LabeledFormInput key="admin_queue">
    <SelectWithIcon
      icon={Icons.Dashboard}
      items={Object.values(QueueName).map((q) => ({ Id: q, Name: q }))}
      bind:value={$form.queue}
      attr={{ name: 'queue', required: true, onchange: () => (hasResults = false) }}
    />
  </LabeledFormInput>

  <LabeledFormInput
    key="admin_jobId"
    bind:value={$form.jobId}
    input={{
      name: 'jobId',
      required: true,
      onchange: () => (hasResults = false)
    }}
    validate={false}
  />

  <div class="my-2">
    <SubmitButton
      icon={hasResults ? Icons.RefreshOn : Icons.Search}
      key="common_search"
      formaction="?/find"
    />
    <SubmitButton
      icon={Icons.Trash}
      class="btn-warning"
      key="common_cancel"
      formaction="?/cancel"
      disabled={!hasResults ||
        !currentJob ||
        currentJob.data['type'] !== JobType.System_RefreshLangTags ||
        currentJob.status !== 'active'}
    />
  </div>
</form>

{#if currentJob}
  <DataDisplayBox
    class="min-h-64"
    title={currentJob.name}
    fields={[
      {
        key: 'buildEngines_status',
        value: `${currentJob.status} (${JSON.stringify(currentJob.progress)}${isNaN(Number(currentJob.progress)) ? '' : '%'})`
      },
      {
        key: 'project_createdOn',
        value: getRelativeTimeValue(new Date(currentJob.created))
      },
      {
        key: 'common_started',
        value: getRelativeTimeValue(
          currentJob.started !== undefined ? new Date(currentJob.started) : null
        )
      }
    ]}
  >
    <!-- prettier-ignore -->
    <textarea readonly={true} class="textarea w-full min-h-48">{JSON.stringify(currentJob.data, null, 4)}</textarea>
  </DataDisplayBox>
{:else if hasResults}
  {m.common_noResults()}
{/if}
