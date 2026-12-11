import type { Prisma } from '@prisma/client';
import { ChangeRequestAction } from '$lib/google-play';
import type { Locale as DefaultLocale } from '$lib/paraglide/runtime';
import {
  ApplicationType,
  ProductTransitionType,
  ProjectActionString,
  ProjectActionType,
  ProjectActionValue,
  RoleId,
  StoreType,
  WorkflowType
} from '$lib/prisma';
import { ProductActionType } from '$lib/products';
import type { ValidI13nKey } from '$lib/utils';
import { ProductType, WorkflowAction } from '$lib/workflowTypes';

export function getActionIcon(type: ProductActionType) {
  switch (type) {
    case ProductActionType.Rebuild:
      return 'carbon:build-run';
    case ProductActionType.Republish:
      return 'carbon:ibm-elo-publishing';
    case ProductActionType.CancelWorkflow:
      return 'mdi:cancel-octagon';
    default:
      return 'carbon:stop-filled';
  }
}

const appIcons = import.meta.glob('/src/lib/icons/app-builders/*.svg', {
  eager: true,
  import: 'default',
  query: '?url'
}) as Record<string, string>;

export function getAppIcon(type: ApplicationType) {
  return (
    appIcons[
      `/src/lib/icons/app-builders/${typeof type === 'string' ? type : ApplicationType[type]}.svg`
    ] ?? ''
  );
}

export function getAuthIcon(id: string) {
  if (id.startsWith('google-')) {
    return 'flat-color-icons:google';
  } else if (id.startsWith('auth0')) {
    return 'simple-icons:auth0';
  } else if (/\|paratext\|/.test(id)) {
    return getStaticImage('paratext.png');
  } else {
    return 'carbon:unknown';
  }
}

export function getFileIcon(fileType: string) {
  switch (fileType) {
    case 'aab':
    case 'apk':
      return getProductIcon(ProductType.Android_GooglePlay);
    case 'version_code':
    case 'version':
      return 'mdi:tag';
    case 'play-listing':
    case 'asset-preview':
      return Icons.Web;
    case 'about':
    case 'play-listing-manifest':
    case 'package_name':
    case 'whats_new':
    case 'data-management':
      return Icons.Info;
    case 'cloudWatch':
    case 'consoleText':
      return 'mdi:console';
    case 'html':
    case 'pwa':
    case 'asset-package':
    case 'play-listing-download':
      return Icons.Archive;
    case 'encrypted_key':
      return Icons.Key;
    case 'data-safety-csv':
      return 'mingcute:safety-certificate-fill';
    case 'publish_properties':
    case 'asset-notify':
    default:
      return Icons.File;
  }
}

export const DefaultFlags = new Map<DefaultLocale, string>([
  ['en-US', 'circle-flags:us'],
  ['es-419', 'circle-flags:mx'],
  ['fr-FR', 'circle-flags:fr']
]) as ReadonlyMap<DefaultLocale, string>;

export function getFlagIcon<Locale extends string>(
  locale: Locale,
  map: ReadonlyMap<Locale, string>
) {
  const f = map.get(locale);
  if (!f) {
    console.warn(`Unrecognized language tag ${locale} in getFlag, using default flag.`);
    return 'circle-flags:un'; // UN flag as fallback
  } else {
    return f;
  }
}

export function getProductIcon(type: ProductType) {
  switch (type) {
    case ProductType.Web:
      return 'mdi:web';
    case ProductType.AssetPackage:
      return 'mdi:archive';
    default:
      return 'flat-color-icons:android-os';
  }
}

export function getProjectActionIcon(
  args: Prisma.ProjectActionsGetPayload<{ select: { ActionType: true; Action: true; Value: true } }>
) {
  switch (args.ActionType) {
    case ProjectActionType.Archival:
      switch (args.Action as ValidI13nKey) {
        case ProjectActionString.Archive:
          return Icons.Archive;
        default:
          return Icons.ReactivateProject;
      }
    case ProjectActionType.Access:
      switch (args.Action.replace(/Project /, '')) {
        case 'Upload':
          return 'material-symbols:upload';
        case 'Download':
          return Icons.Download;
        default:
          return Icons.Star;
      }
    case ProjectActionType.OwnerGroup:
      switch (args.Action as ValidI13nKey) {
        case ProjectActionString.AssignGroup:
          return Icons.AddGroup;
        default:
          return Icons.AddUser;
      }
    case ProjectActionType.Product:
      switch (args.Action as ValidI13nKey) {
        case ProjectActionString.AddProduct:
          return Icons.AddProduct;
        default:
          return Icons.Trash;
      }
    case ProjectActionType.Author:
      switch (args.Action as ValidI13nKey) {
        case ProjectActionString.AddAuthor:
          return Icons.AddAuthor;
        default:
          return Icons.Trash;
      }
    case ProjectActionType.Reviewer:
      switch (args.Action as ValidI13nKey) {
        case ProjectActionString.AddReviewer:
          return Icons.AddReviewer;
        default:
          return Icons.Trash;
      }
    case ProjectActionType.EditField:
      switch (args.Value as ValidI13nKey) {
        case ProjectActionValue.AutoPublishOn:
          return Icons.RefreshOn;
        case ProjectActionValue.AutoPublishOff:
          return Icons.RefreshOff;
        case ProjectActionValue.DownloadsOn:
          return Icons.Download;
        case ProjectActionValue.DownloadsOff:
          return Icons.DownloadOff;
        case ProjectActionValue.RebuildsOn:
          return Icons.UpdateOn;
        case ProjectActionValue.RebuildsOff:
          return Icons.UpdateOff;
        case ProjectActionValue.VisibilityOn:
          return Icons.Visible;
        case ProjectActionValue.VisibilityOff:
          return Icons.Invisible;
        default:
          return Icons.Edit;
      }
    case ProjectActionType.Creation:
      switch (args.Action) {
        case ProjectActionString.CreateProject:
          return Icons.AddProject;
        default:
          return Icons.Import;
      }
    default:
      return '';
  }
}

export function getRoleIcon(role: RoleId) {
  switch (role) {
    case RoleId.SuperAdmin:
    case RoleId.OrgAdmin:
      return 'eos-icons:admin';
    case RoleId.AppBuilder:
      return 'mdi:worker';
    case RoleId.Author:
      return 'mdi:pencil';
    case RoleId.SupportAgent:
      return 'mdi:headset';
  }
}

const staticIcons = import.meta.glob('/src/lib/icons/static/*', {
  eager: true,
  import: 'default',
  query: '?url'
}) as Record<string, string>;

type StaticImage = 'paratext.png';

export function getStaticImage(src: StaticImage) {
  return staticIcons[`/src/lib/icons/static/${src}`] ?? '';
}

export function getStoreIcon(type: StoreType) {
  switch (type) {
    case StoreType.GooglePlay:
      return 'logos:google-play-icon';
    case StoreType.S3:
      return 'logos:aws-s3';
    case StoreType.Cloud:
      return 'material-symbols:cloud';
    default:
      return 'ic:twotone-store';
  }
}

export function getTransitionIcon(
  transitionType: ProductTransitionType,
  workflowType: WorkflowType,
  command: string | null
) {
  switch (transitionType) {
    case ProductTransitionType.Activity:
      return '';
    case ProductTransitionType.StartWorkflow:
      return getWorkflowIcon(workflowType);
    case ProductTransitionType.EndWorkflow:
      return Icons.Checkmark;
    case ProductTransitionType.CancelWorkflow:
      return getActionIcon(ProductActionType.CancelWorkflow);
    case ProductTransitionType.ProjectAccess:
      return getProjectActionIcon({
        ActionType: ProjectActionType.Access,
        Action: command ?? '',
        Value: null
      });
    case ProductTransitionType.Migration:
      return Icons.Transfer;
    case ProductTransitionType.Archival:
      return Icons.Archive;
    case ProductTransitionType.Reactivation:
      return Icons.ReactivateProject;
    case ProductTransitionType.Transfer:
      return Icons.Transfer;
    case ProductTransitionType.Update:
      return Icons.Edit;
  }
}

export function getWorkflowIcon(type: WorkflowType) {
  switch (type) {
    case WorkflowType.Startup:
      return 'majesticons:rocket-3-start-line';
    case WorkflowType.Rebuild:
      return 'carbon:build-run';
    case WorkflowType.Republish:
      return 'carbon:ibm-elo-publishing';
    default:
      return '';
  }
}

export function getWorkflowActionIcon(type: WorkflowAction | ChangeRequestAction) {
  switch (type) {
    case WorkflowAction.Continue:
      return 'wordpress:next';
    case ChangeRequestAction.Mark_Complete:
    case WorkflowAction.Approve:
      return 'mdi:approve';
    case WorkflowAction.Hold:
      return 'gridicons:pause';
    case WorkflowAction.Cancel:
    case WorkflowAction.Reject:
      return 'mdi:cancel';
    case WorkflowAction.Jump:
      return 'mdi:jump';
    case WorkflowAction.New_App:
      return 'mingcute:file-new-line';
    case WorkflowAction.Existing_App:
      return Icons.GooglePlay;
    case ChangeRequestAction.Transfer_to_Admin:
    case ChangeRequestAction.Transfer_to_Owner:
    case WorkflowAction.Transfer_to_Authors:
      return Icons.Transfer;
    case WorkflowAction.Take_Back:
      return 'icon-park-outline:return';
    case WorkflowAction.Email_Reviewers:
      return Icons.Email;
    case WorkflowAction.Reset:
      return Icons.RefreshOn;
    default:
      return '';
  }
}

export const Icons = {
  Active: 'hugeicons:activity-03',
  AddAuthor: 'mdi:pencil-add',
  AddGeneric: 'material-symbols:add',
  AddGroup: 'fluent-mdl2:add-group',
  AddProduct: 'system-uicons:box-add',
  AddProject: 'material-symbols:add-card-outline',
  AddReviewer: 'mdi:eye-add',
  AddStore: 'hugeicons:store-add-02',
  AddStoreType: 'hugeicons:store-add-01',
  AddUser: 'mdi:user-add',
  AddUsers: 'material-symbols:group-add',
  Archive: 'material-symbols:archive',
  Back: 'mdi:arrow-left',
  BuildEngine: 'carbon:build-image',
  Cancel: 'icon-park-outline:return',
  Checkmark: 'mdi:check',
  Close: 'mdi:close',
  Copy: 'mdi:content-copy',
  Dashboard: 'clarity:dashboard-line',
  DateRange: 'material-symbols:date-range',
  Directory: 'lsicon:folder-files-filled',
  Download: 'material-symbols:download',
  DownloadOff: 'material-symbols:file-download-off',
  Dropdown: 'gridicons:dropdown',
  Edit: 'mdi:pencil',
  Email: 'ic:baseline-email',
  Empty: '',
  File: 'mdi:file',
  FolderZip: 'mdi:folder-zip-outline',
  Forum: 'charm:messages',
  GearOff: 'pepicons-pop:gear-off',
  GearOn: 'pepicons-pop:gear',
  GooglePlay: 'mdi:google-play',
  Group: 'mdi:user-group',
  Hamburger: 'mdi:hamburger-menu',
  Help: 'material-symbols:help',
  Image: 'material-symbols:image',
  Import: 'tdesign:import',
  Info: 'mdi:info',
  InfoOutline: 'mdi:information-outline',
  Invisible: 'mdi:eye-off-outline',
  Kebab: 'charm:menu-kebab',
  Key: 'material-symbols:key',
  Language: 'mdi:language',
  Locked: 'mdi:lock',
  LogOut: 'mdi:sign-out',
  Name: 'mdi:rename',
  NotifyOff: 'iconamoon:notification-off',
  NotifyOn: 'iconamoon:notification-fill',
  Open: 'mdi:open-in-new',
  Organization: 'clarity:organization-solid',
  Package: 'mdi:package-variant',
  Phone: 'ic:baseline-phone',
  Product: 'system-uicons:box',
  Project: 'material-symbols:credit-card-outline',
  Publish: 'material-symbols:publish',
  ReactivateProject: 'mdi:archive-refresh',
  RefreshOff: 'lucide:refresh-cw-off',
  RefreshOn: 'lucide:refresh-cw',
  Reset: 'ri:reset-right-line',
  Roles: 'oui:app-users-roles',
  Save: 'material-symbols:save-outline',
  Search: 'mdi:search',
  Send: 'material-symbols:send',
  Settings: 'material-symbols:settings',
  SortDesc: 'bx:sort-z-a',
  SortAsc: 'bx:sort-a-z',
  SortUp: 'bx:sort-up',
  SortDown: 'bx:sort-down',
  Star: 'material-symbols:star',
  Store: 'ic:twotone-store',
  StoreMenu: 'hugeicons:store-04',
  StoreTypeMenu: 'hugeicons:store-management-01',
  Tasks: 'grommet-icons:task',
  Timezone: 'mdi:timezone',
  Transfer: 'bx:transfer',
  Trash: 'mdi:trash',
  TriangleDown: 'mdi:triangle-down',
  TriangleSmallDown: 'mdi:triangle-small-down',
  TriangleSmallUp: 'mdi:triangle-small-up',
  TriangleUp: 'mdi:triangle',
  Unlocked: 'mdi:lock-open-variant',
  UpdateOff: 'ic:baseline-update-disabled',
  UpdateOn: 'ic:baseline-update',
  URL: 'solar:link-bold',
  User: 'mdi:user',
  Visible: 'mdi:eye',
  Web: 'mdi:web',
  Workflow: 'hugeicons:workflow-square-03'
} as const;

export type IconType =
  | (typeof Icons)[keyof typeof Icons]
  | ReturnType<
      | typeof getActionIcon
      | typeof getAppIcon
      | typeof getFileIcon
      | typeof getFlagIcon
      | typeof getProductIcon
      | typeof getProjectActionIcon
      | typeof getRoleIcon
      | typeof getStaticImage
      | typeof getStoreIcon
      | typeof getTransitionIcon
      | typeof getWorkflowIcon
      | typeof getWorkflowActionIcon
    >;
