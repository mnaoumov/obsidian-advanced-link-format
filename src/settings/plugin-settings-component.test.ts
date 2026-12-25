import type { DataHandler } from '@mnaoumov/obsidian-lib/data-handler';
import type { PluginEventSource } from '@mnaoumov/obsidian-lib/plugin/plugin-event-source';
import type { AsyncEventRef } from '@mnaoumov/typescript-lib/async-events';

import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import {
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { LinkConversionMode } from './link-conversion-mode.ts';
import { LinkPathFormatMode } from './link-path-format-mode.ts';
import { LinkSyntaxMode } from './link-syntax-mode.ts';
import { PluginSettingsComponent } from './plugin-settings-component.ts';
import { PluginSettings } from './plugin-settings.ts';

interface CreateComponentOptions {
  readonly loadDataReturnValue?: null | Record<string, unknown>;
}

function createComponent(options?: CreateComponentOptions): PluginSettingsComponent {
  const dataHandler = strictProxy<DataHandler>({
    loadData: vi.fn<() => Promise<null | Record<string, unknown>>>().mockResolvedValue(options?.loadDataReturnValue ?? null),
    recoveryStore: null,
    saveData: vi.fn<(data: unknown) => Promise<void>>().mockResolvedValue(undefined)
  });
  const pluginEventSource = strictProxy<PluginEventSource>({
    off: vi.fn(),
    offref: vi.fn(),
    on() {
      return castTo<AsyncEventRef>({ id: 0 });
    },
    once() {
      return castTo<AsyncEventRef>({ id: 0 });
    }
  });
  return new PluginSettingsComponent({ dataHandler, pluginEventSource });
}

describe('PluginSettingsComponent', () => {
  describe('constructor', () => {
    it('should create component with default settings', () => {
      const component = createComponent();

      expect(component.settings).toBeDefined();
      expect(component.defaultSettings).toBeInstanceOf(PluginSettings);
    });
  });

  describe('validators', () => {
    it('should accept valid string paths', async () => {
      const component = createComponent();
      const settings = new PluginSettings();
      settings.includePaths = ['some/path'];

      const result = await component.validate(settings);

      expect(result.includePaths).toBeUndefined();
    });

    it('should accept valid regex paths', async () => {
      const component = createComponent();
      const settings = new PluginSettings();
      settings.includePaths = [String.raw`/.+\.md$/`];

      const result = await component.validate(settings);

      expect(result.includePaths).toBeUndefined();
    });

    it('should reject invalid regex paths in includePaths', async () => {
      const component = createComponent();
      const settings = new PluginSettings();
      Object.defineProperty(settings, 'includePaths', { get: () => ['/[invalid/'] });

      const result = await component.validate(settings);

      expect(result.includePaths).toMatch(/^Invalid regular expression: \/\[invalid\/ \(.+\)$/);
    });

    it('should reject invalid regex paths in excludePaths', async () => {
      const component = createComponent();
      const settings = new PluginSettings();
      Object.defineProperty(settings, 'excludePaths', { get: () => ['/[invalid/'] });

      const result = await component.validate(settings);

      expect(result.excludePaths).toMatch(/^Invalid regular expression: \/\[invalid\/ \(.+\)$/);
    });

    it('should reject invalid regex paths in excludeLinkTargetPaths', async () => {
      const component = createComponent();
      const settings = new PluginSettings();
      Object.defineProperty(settings, 'excludeLinkTargetPaths', { get: () => ['/[invalid/'] });

      const result = await component.validate(settings);

      expect(result.excludeLinkTargetPaths).toMatch(/^Invalid regular expression: \/\[invalid\/ \(.+\)$/);
    });

    it('should accept valid glob paths', async () => {
      const component = createComponent();
      const settings = new PluginSettings();
      settings.includePaths = ['*.md', 'Attachments/**/*.pdf', 'tmp*/'];

      const result = await component.validate(settings);

      expect(result.includePaths).toBeUndefined();
    });

    it('should reject a glob whose character class is never closed', async () => {
      const component = createComponent();
      const settings = new PluginSettings();
      Object.defineProperty(settings, 'includePaths', { get: () => ['[not-closed'] });

      const result = await component.validate(settings);

      expect(result.includePaths).toMatch(/^Invalid glob pattern: \[not-closed \(.+\)$/);
    });

    it('should accept an escaped bracket in a plain path', async () => {
      const component = createComponent();
      const settings = new PluginSettings();
      settings.includePaths = [String.raw`Notes \[old\]`];

      const result = await component.validate(settings);

      expect(result.includePaths).toBeUndefined();
    });

    it('should accept empty paths array', async () => {
      const component = createComponent();
      const settings = new PluginSettings();
      settings.includePaths = [];

      const result = await component.validate(settings);

      expect(result.includePaths).toBeUndefined();
    });
  });

  describe('legacy settings converters', () => {
    it('should convert allowEmptyEmbedAlias to shouldAllowEmptyEmbedAlias', async () => {
      const component = createComponent({
        loadDataReturnValue: { allowEmptyEmbedAlias: false }
      });
      await component.loadWithPromises();

      expect(component.settings.shouldAllowEmptyEmbedAlias).toBe(false);
    });

    it('should convert automaticallyConvertNewLinks to the OnExplicitCommand link conversion mode when false', async () => {
      const component = createComponent({
        loadDataReturnValue: { automaticallyConvertNewLinks: false }
      });
      await component.loadWithPromises();

      expect(component.settings.linkConversionMode).toBe(LinkConversionMode.OnExplicitCommand);
    });

    it('should convert automaticallyConvertNewLinks to the OnEveryModification link conversion mode when true', async () => {
      const component = createComponent({
        loadDataReturnValue: { automaticallyConvertNewLinks: true }
      });
      await component.loadWithPromises();

      expect(component.settings.linkConversionMode).toBe(LinkConversionMode.OnEveryModification);
    });

    it('should convert shouldAutomaticallyConvertNewLinks to the OnExplicitCommand link conversion mode when false', async () => {
      const component = createComponent({
        loadDataReturnValue: { shouldAutomaticallyConvertNewLinks: false }
      });
      await component.loadWithPromises();

      expect(component.settings.linkConversionMode).toBe(LinkConversionMode.OnExplicitCommand);
    });

    it('should convert shouldAutomaticallyConvertNewLinks to the OnEveryModification link conversion mode when true', async () => {
      const component = createComponent({
        loadDataReturnValue: { shouldAutomaticallyConvertNewLinks: true }
      });
      await component.loadWithPromises();

      expect(component.settings.linkConversionMode).toBe(LinkConversionMode.OnEveryModification);
    });

    // Both rename keys now end up parked for `Advanced Rename and Delete Handler`, which owns the setting since
    // 5.0.0. Without the converter the value would be stripped from `data.json` on the first save, before it
    // could ever be offered.
    it('should park automaticallyUpdateLinksOnRenameOrMove as the proposed rename handling', async () => {
      const component = createComponent({
        loadDataReturnValue: { automaticallyUpdateLinksOnRenameOrMove: false }
      });
      await component.loadWithPromises();

      expect(component.settings.proposedShouldHandleRenames).toBe(false);
    });

    it('should park shouldAutomaticallyUpdateLinksOnRenameOrMove as the proposed rename handling', async () => {
      const component = createComponent({
        loadDataReturnValue: { shouldAutomaticallyUpdateLinksOnRenameOrMove: false }
      });
      await component.loadWithPromises();

      expect(component.settings.proposedShouldHandleRenames).toBe(false);
    });

    it('should convert shouldPreserveExistingLinkStyle to the PreserveExisting link syntax mode when true', async () => {
      const component = createComponent({
        loadDataReturnValue: { shouldPreserveExistingLinkStyle: true }
      });
      await component.loadWithPromises();

      expect(component.settings.linkSyntaxMode).toBe(LinkSyntaxMode.PreserveExisting);
    });

    it('should convert shouldPreserveExistingLinkStyle to the ObsidianSettingsDefault link syntax mode when false', async () => {
      const component = createComponent({
        loadDataReturnValue: { shouldPreserveExistingLinkStyle: false }
      });
      await component.loadWithPromises();

      expect(component.settings.linkSyntaxMode).toBe(LinkSyntaxMode.ObsidianSettingsDefault);
    });

    // The legacy key is deleted from `data.json` once converted, so every later load arrives without it. If
    // the converter read that absence as `false` it would reset a user who has since picked `Markdown`.
    it('should leave an explicit link syntax mode alone once the legacy key is gone', async () => {
      const component = createComponent({
        loadDataReturnValue: { linkSyntaxMode: LinkSyntaxMode.Markdown }
      });
      await component.loadWithPromises();

      expect(component.settings.linkSyntaxMode).toBe(LinkSyntaxMode.Markdown);
    });

    it.each(Object.values(LinkSyntaxMode))('should carry linkStyleMode %s over to linkSyntaxMode', async (mode) => {
      const component = createComponent({ loadDataReturnValue: { linkStyleMode: mode } });
      await component.loadWithPromises();

      expect(component.settings.linkSyntaxMode).toBe(mode);
      expect(component.settings).not.toHaveProperty('linkStyleMode');
    });

    it.each(Object.values(LinkPathFormatMode))('should carry linkPathStyleMode %s over to linkPathFormatMode', async (mode) => {
      const component = createComponent({ loadDataReturnValue: { linkPathStyleMode: mode } });
      await component.loadWithPromises();

      expect(component.settings.linkPathFormatMode).toBe(mode);
      expect(component.settings).not.toHaveProperty('linkPathStyleMode');
    });

    it('should prefer linkStyleMode over the older shouldPreserveExistingLinkStyle', async () => {
      const component = createComponent({
        loadDataReturnValue: { linkStyleMode: LinkSyntaxMode.Markdown, shouldPreserveExistingLinkStyle: true }
      });
      await component.loadWithPromises();

      expect(component.settings.linkSyntaxMode).toBe(LinkSyntaxMode.Markdown);
    });

    it('should convert includeAttachmentExtensionToEmbedAlias to shouldIncludeAttachmentExtensionToEmbedAlias', async () => {
      const component = createComponent({
        loadDataReturnValue: { includeAttachmentExtensionToEmbedAlias: true }
      });
      await component.loadWithPromises();

      expect(component.settings.shouldIncludeAttachmentExtensionToEmbedAlias).toBe(true);
    });

    it('should convert useAngleBrackets to shouldUseAngleBrackets', async () => {
      const component = createComponent({
        loadDataReturnValue: { useAngleBrackets: false }
      });
      await component.loadWithPromises();

      expect(component.settings.shouldUseAngleBrackets).toBe(false);
    });

    it('should convert useLeadingDot to shouldUseLeadingDotForRelativePaths', async () => {
      const component = createComponent({
        loadDataReturnValue: { useLeadingDot: false }
      });
      await component.loadWithPromises();

      expect(component.settings.shouldUseLeadingDotForRelativePaths).toBe(false);
    });

    it('should convert shouldUseLeadingDot to shouldUseLeadingDotForRelativePaths', async () => {
      const component = createComponent({
        loadDataReturnValue: { shouldUseLeadingDot: false }
      });
      await component.loadWithPromises();

      expect(component.settings.shouldUseLeadingDotForRelativePaths).toBe(false);
    });

    it('should not overwrite settings when legacy fields are undefined', async () => {
      const component = createComponent({
        loadDataReturnValue: {}
      });
      await component.loadWithPromises();

      const defaults = new PluginSettings();
      expect(component.settings.shouldAllowEmptyEmbedAlias).toBe(defaults.shouldAllowEmptyEmbedAlias);
      expect(component.settings.linkConversionMode).toBe(defaults.linkConversionMode);
    });
  });
});
