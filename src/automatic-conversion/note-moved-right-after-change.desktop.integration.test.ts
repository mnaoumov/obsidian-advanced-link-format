/**
 * @file
 *
 * Integration suite for a note that is renamed or deleted right after the change its automatic conversion
 * reacts to, driving a real Obsidian instance.
 *
 * Obsidian runs every file operation through one queue, and an operation keeps the path it was queued with. So a
 * rename queued right behind a write runs BEFORE the read the `modify` handler queues, and that read then looks for
 * the old path: `ENOENT`, for a note that is not deleted at all. A bulk rename does exactly this, and each such note
 * used to end in an `An unhandled error occurred` notice.
 *
 * It is named `*.desktop.integration.test.ts` so it runs only in the desktop integration project: removing a file
 * behind Obsidian's back needs the desktop file system.
 */

import type {
  FileSystemAdapter,
  PluginSettingTab
} from 'obsidian';

import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  beforeAll,
  describe,
  expect,
  it
} from 'vitest';

import type { PluginSettings } from '../settings/plugin-settings.ts';

import { LinkConversionMode } from '../settings/link-conversion-mode.ts';

/**
 * What happens to the note right after its change.
 * - `delete` deletes it through the vault.
 * - `remove-externally` removes the file behind Obsidian's back, so the note is not marked as deleted yet.
 * - `rename` renames it through the vault.
 */
type FollowUp = 'delete' | 'remove-externally' | 'rename';

/**
 * Parameters for {@link runScenario}.
 */
interface RunScenarioParams {
  readonly followUp: FollowUp;
  readonly writer: Writer;
}

/**
 * What one scenario observes after everything has settled.
 */
interface ScenarioResult {
  /**
   * The content of the note at its new path, or `null` if it is not there.
   */
  readonly contentAtNewPath: null | string;

  /**
   * The errors nobody handled, as the plugin's notices report them.
   */
  readonly errorNotices: readonly string[];
}

/**
 * The (otherwise protected) settings component exposed for the test, letting it change settings the
 * same way the plugin's own settings UI does.
 */
interface TestableSettingsComponent {
  readonly editAndSave: (settingsEditor: (settings: PluginSettings) => Promise<void> | void) => Promise<void>;
}

/**
 * The plugin's settings tab, exposing its settings component.
 */
interface TestableSettingsTab extends PluginSettingTab {
  readonly pluginSettingsComponent: TestableSettingsComponent;
}

/**
 * How the note is changed.
 * - `adapter` leaves no content cached, so the probe itself reads the file and is the one to miss it.
 * - `vault` leaves the new content cached, so the probe succeeds and the conversion is the first to look for the file.
 */
type Writer = 'adapter' | 'vault';

const PLUGIN_ID = 'better-markdown-links';
const TARGET_PATH = 'moved-right-after target.md';
const UNCONVERTED_CONTENT = '[link](/moved-right-after%20target.md)';
const CONVERTED_CONTENT = '[link](</moved-right-after target.md>)';

describe('a note moved or deleted right after a change (Desktop)', () => {
  beforeAll(async () => {
    await evalInObsidian({
      async callback({ app, lib: { useVaultConfig }, mode, pluginId, targetPath }) {
        await useVaultConfig({ values: { newLinkFormat: 'absolute', useMarkdownLinks: true } });

        const settingTab = app.setting.pluginTabs.find((tab) => tab.id === pluginId);
        if (!settingTab) {
          throw new Error(`Settings tab not found for plugin: ${pluginId}`);
        }

        await (settingTab as TestableSettingsTab).pluginSettingsComponent.editAndSave((settings) => {
          settings.linkConversionMode = mode;
          settings.shouldUseAngleBrackets = true;
          settings.shouldUseLeadingSlashForAbsolutePaths = true;
        });

        await app.vault.create(targetPath, '# target');
      },
      input: { mode: LinkConversionMode.OnEveryModification, pluginId: PLUGIN_ID, targetPath: TARGET_PATH },
      vaultPath: getTemporaryVault().path
    });
  });

  it.each<Writer>(['adapter', 'vault'])('should convert a note renamed right after a change through the %s, at its new path', async (writer) => {
    const result = await runScenario({ followUp: 'rename', writer });

    expect(result).toEqual({ contentAtNewPath: CONVERTED_CONTENT, errorNotices: [] });
  });

  // The note is gone, so there is nothing to convert and nothing the user could act on.
  it.each<RunScenarioParams>([
    { followUp: 'delete', writer: 'adapter' },
    { followUp: 'delete', writer: 'vault' },
    { followUp: 'remove-externally', writer: 'adapter' },
    { followUp: 'remove-externally', writer: 'vault' }
  ])('should report no error for a note gone right after a change: $followUp, $writer', async (params) => {
    expect(await runScenario(params)).toEqual({ contentAtNewPath: null, errorNotices: [] });
  });
});

/**
 * Changes a fresh note, renames or deletes it before the plugin can have read it, and reports what is left.
 *
 * @param params - See {@link RunScenarioParams}.
 * @returns See {@link ScenarioResult}.
 */
async function runScenario(params: RunScenarioParams): Promise<ScenarioResult> {
  const name = `moved-right-after-${params.followUp}-${params.writer}`;
  return await evalInObsidian({
    async callback({ app, followUp, newPath, sourcePath, unconvertedContent, writer }): Promise<ScenarioResult> {
      const SETTLE_IN_MILLISECONDS = 1500;

      const adapter = app.vault.adapter as FileSystemAdapter;
      const file = await app.vault.create(sourcePath, '');
      for (const noticeEl of document.querySelectorAll('.notice')) {
        noticeEl.remove();
      }

      // Registered after the plugin's own handler, so it runs when the plugin has already queued its read.
      const eventRef = app.vault.on('modify', (modifiedFile) => {
        const fullPath = adapter.getFullPath(sourcePath);
        if (followUp === 'remove-externally' && modifiedFile === file && adapter.fs.existsSync(fullPath)) {
          adapter.fs.unlinkSync(fullPath);
        }
      });

      try {
        // Not awaited one by one: the second operation has to be queued before the first one has run.
        const operations = [writer === 'vault' ? app.vault.modify(file, unconvertedContent) : adapter.write(sourcePath, unconvertedContent)];
        if (followUp === 'rename') {
          operations.push(app.vault.rename(file, newPath));
        } else if (followUp === 'delete') {
          operations.push(app.vault.delete(file));
        }
        await Promise.all(operations);

        // A fixed wait, because the thing under test is that nothing is reported, which has no moment to wait for.
        await sleep(SETTLE_IN_MILLISECONDS);
      } finally {
        app.vault.offref(eventRef);
      }

      return {
        contentAtNewPath: await adapter.exists(newPath) ? await adapter.read(newPath) : null,
        errorNotices: [...document.querySelectorAll('.notice')]
          .map((noticeEl) => noticeEl.textContent)
          .filter((text) => text.includes('unhandled error'))
      };
    },
    input: {
      followUp: params.followUp,
      newPath: `${name}-renamed.md`,
      sourcePath: `${name}.md`,
      unconvertedContent: UNCONVERTED_CONTENT,
      writer: params.writer
    },
    vaultPath: getTemporaryVault().path
  });
}
