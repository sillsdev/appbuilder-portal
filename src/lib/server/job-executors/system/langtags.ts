import type { Job } from 'bullmq';
import { stringify } from 'devalue';
import { XMLParser } from 'fast-xml-parser';
import { existsSync } from 'fs';
import { mkdir, readFile, stat, writeFile } from 'fs/promises';
import { join } from 'path';
import * as v from 'valibot';
import { BullMQ } from '../../bullmq';
import { withAlternates } from '$lib/google-play';
import { addBasicVariants, langtagSchema } from '$lib/ldml';
import { locales as defaultLocales } from '$lib/paraglide/runtime';

const sectionDelim = '********************';

export async function refreshLangTags(
  job: Job<BullMQ.System.RefreshLangTags>,
  signal: AbortSignal | undefined
): Promise<unknown> {
  const localDir = join(process.cwd(), 'languages');
  const googlePlayDir = join(localDir, 'google-play');
  if (!existsSync(localDir)) {
    await mkdir(localDir, { recursive: true });
  }
  if (!existsSync(googlePlayDir)) {
    await mkdir(googlePlayDir, { recursive: true });
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ret: any = {};

  const log = (msg: string) => job.log(msg);

  const lastUpdatedPath = join(localDir, 'last_updated');
  let lastUpdatedMS = 0;
  const startDateMS = Date.now();
  const thirtyDaysMS = 1000 * 60 * 60 * 24 * 30;
  const isStartup = job.queueName === BullMQ.QueueName.System_Startup;

  if (isStartup && existsSync(lastUpdatedPath)) {
    try {
      lastUpdatedMS = parseInt(String(await readFile(lastUpdatedPath)));
    } catch (e) {
      log(`${e}`);
    }
  }

  if (isStartup && startDateMS < lastUpdatedMS + thirtyDaysMS) {
    log(`Last Updated ${new Date(lastUpdatedMS)}`);
    job.updateProgress(100);
    return {
      lastUpdatedMS,
      __thresholdMS: lastUpdatedMS + thirtyDaysMS,
      __startDateMS: startDateMS
    };
  }
  try {
    job.log(sectionDelim);

    const langtagsPath = join(localDir, 'langtags.dev');

    const shouldUpdateLangtags = await shouldUpdate(
      langtagsPath,
      'https://ldml.api.sil.org/langtags.json',
      log,
      { signal }
    );

    ret['langtags'] = shouldUpdateLangtags;

    job.log(sectionDelim);

    job.updateProgress(25);

    if (shouldUpdateLangtags.shouldUpdate) {
      job.log(`${sectionDelim}\nDownloading all supported languages...`);

      const res = await fetchWithLog('https://ldml.api.sil.org/langtags.json', log, { signal });

      if (res?.ok) {
        const langtags = ((await res.json()) as unknown[])
          .map((tag) => {
            const parsed = v.safeParse(langtagSchema, tag);

            return parsed.success ? parsed.output : null;
          })
          .filter((lang) => lang && !lang.tag.startsWith('_'));

        await writeFile(langtagsPath, stringify(langtags));

        job.log(`langtags written to ${langtagsPath}`);

        ret['langtags']['length'] = langtags.length;

        job.log(`Downloaded all supported languages\n${sectionDelim}`);
      } else {
        job.log(`Fetch failed for langtags.json with status ${res?.status}`);
      }
    }
    job.updateProgress(55);

    ret['default'] = {};
    for (const locale of defaultLocales) {
      if (signal?.aborted) break;
      ret['default'][locale] = await getLDML(localDir, locale, log, signal, true);
    }

    job.updateProgress(65);

    // also fetch LDML tags for no script/nation variants as a fallback
    const includeBasic = addBasicVariants(withAlternates());

    ret['google-play'] = {};
    for (const locale of includeBasic) {
      if (signal?.aborted) break;
      ret['google-play'][locale] = await getLDML(
        googlePlayDir,
        locale,
        log,
        signal,
        false,
        includeBasic
      );
    }

    if (!signal?.aborted) {
      await writeFile(lastUpdatedPath, String(Date.now()));
    }

    job.updateProgress(100);
  } catch (err) {
    job.log((err as Error).message);
  }

  return ret;
}

type Logger = (msg: string) => void;

// timeout after 15s
const UPDATE_TIMEOUT_MS = 15_000;

async function fetchWithLog(url: string, logger: Logger, fetchInit: RequestInit = {}) {
  const start = Date.now();
  const timeout = AbortSignal.timeout(UPDATE_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...fetchInit,
      signal: AbortSignal.any([timeout, ...(fetchInit.signal ? [fetchInit.signal] : [])])
    });
    logger(
      `${fetchInit?.method ?? 'GET'} ${url}\n\\=> ${res.status} ${res.statusText} in ${((Date.now() - start) / 1000).toFixed(2)}s`
    );
    return res;
  } catch (e) {
    if (timeout.aborted) {
      logger(
        `${fetchInit?.method ?? 'GET'} ${url}\n\\=> timed out after ${((Date.now() - start) / 1000).toFixed(2)}s`
      );
      return null;
    }

    throw e;
  }
}

async function shouldUpdate(
  localPath: string,
  remotePath: string,
  logger: Logger,
  fetchInit: RequestInit = {}
): Promise<
  | { shouldUpdate: false; status: string }
  | { shouldUpdate: true }
  | { shouldUpdate: boolean; localLastModified: Date; remoteLastModified: Date }
> {
  if (existsSync(localPath)) {
    logger(`Found ${localPath}`);
    try {
      const localLastModified = new Date((await stat(localPath)).mtimeMs);
      const res = await fetchWithLog(remotePath, logger, {
        ...fetchInit,
        method: 'HEAD',
        headers: { 'If-Modified-Since': localLastModified.toUTCString() }
      }).catch((e) => {
        return {
          status: 500,
          statusText: String(e),
          headers: new Headers()
        };
      });
      if (!res || res.status === 304 || res.status >= 400) {
        // HTTP 304 Not Modified
        // HTTP 400+ Client error
        // HTTP 500+ Server error
        return {
          shouldUpdate: false,
          status: res ? res.status + ' ' + res.statusText : 'fetch timed out'
        };
      }
      logger(`Local LastModified: ${localLastModified.valueOf()} (${localLastModified})`);
      // If we can't get the headers, assume we should update?
      const remoteLastModified = new Date(res.headers.get('Last-Modified') ?? Date.now());
      logger(`Remote LastModified: ${remoteLastModified.valueOf()} (${remoteLastModified})`);

      return {
        shouldUpdate: localLastModified.valueOf() < remoteLastModified.valueOf(),
        localLastModified,
        remoteLastModified
      };
    } catch (err) {
      logger((err as Error).message);
    }
  } else {
    logger(`${localPath} does not exist`);
  }
  return {
    shouldUpdate: true
  };
}

function mapXMLAttributes(item: Record<string, unknown>) {
  return [item['@_type'], item['#text']];
}

async function getLDML<Locale extends string>(
  localDir: string,
  lang: string,
  logger: Logger,
  signal: AbortSignal | undefined,
  includeTerritories: boolean,
  locales?: Readonly<Locale[]>
) {
  const finalDir = join(localDir, lang);
  if (!existsSync(finalDir)) {
    await mkdir(finalDir, { recursive: true });
  }
  const finalName = join(finalDir, 'ldml.dev');
  const revIdFileName = join(finalDir, 'revid');
  const endpoint = `https://ldml.api.sil.org/${lang}`;

  logger(`${sectionDelim}`);

  let revid = '';
  let update: Awaited<ReturnType<typeof shouldUpdate>> & {
    code?: string;
    foundRevid?: string;
    languages?: number;
    territories?: number;
    revid?: string;
  } = { shouldUpdate: true };
  try {
    if (existsSync(revIdFileName)) {
      revid = (await readFile(revIdFileName, { signal })).toString();
      update = await shouldUpdate(finalName, endpoint + '?revid=' + revid, logger, { signal });
    } else {
      logger(`${revIdFileName} does not exist`);
    }

    update['code'] = lang;

    update['foundRevid'] = revid;

    if (update.shouldUpdate || !revid) {
      logger(`Downloading ldml data for ${lang}...`);

      const res = await fetchWithLog(endpoint + '?inc[0]=localeDisplayNames', logger, { signal });

      if (res?.ok) {
        const parser = new XMLParser({
          ignoreAttributes: false,
          attributeNamePrefix: '@_'
        });
        const parsed = parser.parse(await res.text());

        revid = parsed.ldml.identity.special['sil:identity']['@_revid'];

        const output = {
          languages: new Map<Locale, string>(
            parsed.ldml.localeDisplayNames.languages.language
              .map(mapXMLAttributes)
              .map(([code, name]: [string, string]) => [code.replace(/_/g, '-'), name])
              .filter(([code, _]: [Locale, string]) => !locales?.length || locales.includes(code))
          )
        } as Record<string, Map<string, string>>;

        if (includeTerritories) {
          output['territories'] = new Map<string, string>(
            parsed.ldml.localeDisplayNames.territories.territory.map(mapXMLAttributes)
          );
        }

        update['languages'] = output['languages'].size;
        if (includeTerritories) {
          update['territories'] = output['territories'].size;
        }
        update['revid'] = revid;

        if (!signal?.aborted) {
          await writeFile(finalName, stringify(output));
          await writeFile(revIdFileName, revid);
        }

        logger(`Localized language names for ${lang} written to ${finalName}`);
      } else {
        logger(`Fetch failed for ${lang} with status ${res?.status}`);
      }
    } else {
      logger(`Skipping ${lang}\n${sectionDelim}`);
    }
  } catch (e) {
    logger((e as Error).message);
  }

  return update;
}
