import { LinkPathFormat } from '@mnaoumov/obsidian-lib/link';
import {
  describe,
  expect,
  it
} from 'vitest';

import { LinkConversionMode } from './link-conversion-mode.ts';
import { LinkPathFormatMode } from './link-path-format-mode.ts';
import { LinkSyntaxMode } from './link-syntax-mode.ts';
import { PluginSettings } from './plugin-settings.ts';

describe('PluginSettings', () => {
  describe('constructor', () => {
    it('should set default values', () => {
      const settings = new PluginSettings();

      expect(settings.isAdvancedRenameAndDeleteHandlerSuggestionDeclined).toBe(false);
      expect(settings.linkConversionMode).toBe(LinkConversionMode.OnSaveCommand);
      expect(settings.linkPathFormatMode).toBe(LinkPathFormatMode.ObsidianSettingsDefault);
      expect(settings.linkSyntaxMode).toBe(LinkSyntaxMode.ObsidianSettingsDefault);
      expect(settings.shouldAllowEmptyEmbedAlias).toBe(true);
      expect(settings.shouldConvertFrontmatterWikilinksToMarkdown).toBe(false);
      expect(settings.shouldIncludeAttachmentExtensionToEmbedAlias).toBe(false);
      expect(settings.shouldNormalizeFileLinks).toBe(true);
      expect(settings.shouldResolveGitHubHeadingAnchors).toBe(true);
      expect(settings.shouldResolveLinksStrictly).toBe(false);
      expect(settings.shouldResolveUniqueNamesWhenStrict).toBe(false);
      expect(settings.shouldUseAngleBrackets).toBe(true);
      expect(settings.shouldUseGitHubHeadingAnchors).toBe(false);
      expect(settings.shouldUseLeadingDotForRelativePaths).toBe(true);
      expect(settings.shouldUseLeadingSlashForAbsolutePaths).toBe(true);
    });

    // A fresh install has nothing to hand to `Advanced Rename and Delete Handler`, and must never be told it
    // has a migration waiting — only a legacy converter puts a value here.
    it('should resolve GitHub heading anchors while either setting asks for it', () => {
      const settings = new PluginSettings();
      expect(settings.isGitHubHeadingAnchorResolutionEnabled()).toBe(true);

      settings.shouldResolveGitHubHeadingAnchors = false;
      expect(settings.isGitHubHeadingAnchorResolutionEnabled()).toBe(false);

      settings.shouldUseGitHubHeadingAnchors = true;
      expect(settings.isGitHubHeadingAnchorResolutionEnabled()).toBe(true);
    });

    it('should have no pending rename-handling migration', () => {
      const settings = new PluginSettings();

      expect(settings.proposedShouldHandleRenames).toBeNull();
    });

    it('should set default exclude paths for excalidraw and tldraw', () => {
      const settings = new PluginSettings();

      expect(settings.excludePaths).toEqual([String.raw`/.+\.excalidraw\.md$/`, String.raw`/.+\.tldraw\.md$/`]);
    });

    it('should have empty include paths by default', () => {
      const settings = new PluginSettings();

      expect(settings.includePaths).toEqual([]);
    });
  });

  describe('excludePaths', () => {
    it('should get and set exclude paths', () => {
      const settings = new PluginSettings();
      const newPaths = ['/custom-exclude/'];

      settings.excludePaths = newPaths;

      expect(settings.excludePaths).toEqual(newPaths);
    });
  });

  describe('excludeLinkTargetPaths', () => {
    it('should exclude no link target by default', () => {
      const settings = new PluginSettings();

      expect(settings.excludeLinkTargetPaths).toEqual([]);
      expect(settings.isLinkTargetPathExcluded('Bases/table.base')).toBe(false);
    });

    // Its own matcher, separate from the note paths: a note path list must not leak into it, nor it into them.
    it('should match only its own entries, independently of the note exclude paths', () => {
      const settings = new PluginSettings();

      settings.excludeLinkTargetPaths = ['*.base'];

      expect(settings.excludeLinkTargetPaths).toEqual(['*.base']);
      expect(settings.isLinkTargetPathExcluded('Bases/table.base')).toBe(true);
      expect(settings.isLinkTargetPathExcluded('note.md')).toBe(false);
      expect(settings.isLinkTargetPathExcluded('drawing.excalidraw.md')).toBe(false);
      expect(settings.isPathIgnored('Bases/table.base')).toBe(false);
    });
  });

  describe('includePaths', () => {
    it('should get and set include paths', () => {
      const settings = new PluginSettings();
      const newPaths = ['/custom-include/'];

      settings.includePaths = newPaths;

      expect(settings.includePaths).toEqual(newPaths);
    });
  });

  describe('buildLinkPathFormatParams', () => {
    // Under the default, `@mnaoumov/obsidian-lib` reads the leading dot and slash off the link being replaced.
    // Stating them would rewrite links nobody asked to have rewritten.
    it('should state the format alone under the Obsidian default', () => {
      const settings = new PluginSettings();

      expect(settings.buildLinkPathFormatParams(LinkPathFormat.ObsidianSettingsDefault)).toEqual({
        linkPathFormat: LinkPathFormat.ObsidianSettingsDefault
      });
    });

    // The original link's own dot and slash are evidence about a path format it no longer has: forcing
    // relative on an absolute link to a sibling note would otherwise drop the `./` the plugin exists for.
    it('should state both decorations under a forced format', () => {
      const settings = new PluginSettings();
      settings.shouldUseLeadingDotForRelativePaths = false;
      settings.shouldUseLeadingSlashForAbsolutePaths = true;

      expect(settings.buildLinkPathFormatParams(LinkPathFormat.RelativePathToTheSource)).toEqual({
        linkPathFormat: LinkPathFormat.RelativePathToTheSource,
        shouldUseLeadingDotForRelativePaths: false,
        shouldUseLeadingSlashForAbsolutePaths: true
      });
    });

    it('should state both decorations under every other forced format too', () => {
      const settings = new PluginSettings();

      for (const linkPathFormat of [LinkPathFormat.AbsolutePathInVault, LinkPathFormat.ShortestPathWhenPossible]) {
        expect(settings.buildLinkPathFormatParams(linkPathFormat)).toEqual({
          linkPathFormat,
          shouldUseLeadingDotForRelativePaths: true,
          shouldUseLeadingSlashForAbsolutePaths: true
        });
      }
    });
  });

  describe('getGeneratedLinkPathFormat', () => {
    it('should force the format in every mode but the Obsidian default', () => {
      const settings = new PluginSettings();

      settings.linkPathFormatMode = LinkPathFormatMode.RelativePathToTheSource;
      expect(settings.getGeneratedLinkPathFormat()).toBe('RelativePathToTheSource');
      settings.linkPathFormatMode = LinkPathFormatMode.ShortestPathWhenPossible;
      expect(settings.getGeneratedLinkPathFormat()).toBe('ShortestPathWhenPossible');
      settings.linkPathFormatMode = LinkPathFormatMode.AbsolutePathInVault;
      expect(settings.getGeneratedLinkPathFormat()).toBe('AbsolutePathInVault');
    });

    // Not for the `originalLink` inference `getGeneratedLinkSyntax` protects — there is none for the path
    // format — but because these params are merged with `Object.assign`, so a key left in place would
    // clobber another plugin's default instead of standing aside for it.
    it('should say nothing under the Obsidian default, so the merge stands aside', () => {
      const settings = new PluginSettings();

      settings.linkPathFormatMode = LinkPathFormatMode.ObsidianSettingsDefault;
      expect(settings.getGeneratedLinkPathFormat()).toBeNull();
    });
  });

  describe('getGeneratedLinkSyntax', () => {
    it('should force Markdown only in the Markdown mode', () => {
      const settings = new PluginSettings();

      settings.linkSyntaxMode = LinkSyntaxMode.Markdown;
      expect(settings.getGeneratedLinkSyntax()).toBe('Markdown');
    });

    // The other two modes ARE what `@mnaoumov/obsidian-lib` does with no syntax at all, and saying so out loud
    // would beat the `originalLink` inference embed demotion depends on.
    it('should say nothing in the other modes, leaving the inference alone', () => {
      const settings = new PluginSettings();

      settings.linkSyntaxMode = LinkSyntaxMode.PreserveExisting;
      expect(settings.getGeneratedLinkSyntax()).toBeNull();
      settings.linkSyntaxMode = LinkSyntaxMode.ObsidianSettingsDefault;
      expect(settings.getGeneratedLinkSyntax()).toBeNull();
    });
  });

  describe('getLinkPathFormat', () => {
    it('should map each mode to its link path format', () => {
      const settings = new PluginSettings();

      settings.linkPathFormatMode = LinkPathFormatMode.AbsolutePathInVault;
      expect(settings.getLinkPathFormat()).toBe('AbsolutePathInVault');
      settings.linkPathFormatMode = LinkPathFormatMode.ObsidianSettingsDefault;
      expect(settings.getLinkPathFormat()).toBe('ObsidianSettingsDefault');
      settings.linkPathFormatMode = LinkPathFormatMode.RelativePathToTheSource;
      expect(settings.getLinkPathFormat()).toBe('RelativePathToTheSource');
      settings.linkPathFormatMode = LinkPathFormatMode.ShortestPathWhenPossible;
      expect(settings.getLinkPathFormat()).toBe('ShortestPathWhenPossible');
    });
  });

  describe('getLinkSyntax', () => {
    it('should map each mode to its link syntax', () => {
      const settings = new PluginSettings();

      settings.linkSyntaxMode = LinkSyntaxMode.Markdown;
      expect(settings.getLinkSyntax()).toBe('Markdown');
      settings.linkSyntaxMode = LinkSyntaxMode.PreserveExisting;
      expect(settings.getLinkSyntax()).toBe('PreserveExisting');
      settings.linkSyntaxMode = LinkSyntaxMode.ObsidianSettingsDefault;
      expect(settings.getLinkSyntax()).toBe('ObsidianSettingsDefault');
    });
  });

  describe('isPathIgnored', () => {
    it('should not ignore paths when exclude paths are empty and include paths are empty', () => {
      const settings = new PluginSettings();
      settings.excludePaths = [];

      expect(settings.isPathIgnored('some/path.md')).toBe(false);
    });

    it('should ignore paths matching exclude regex patterns', () => {
      const settings = new PluginSettings();

      expect(settings.isPathIgnored('drawings/test.excalidraw.md')).toBe(true);
      expect(settings.isPathIgnored('drawings/test.tldraw.md')).toBe(true);
    });

    it('should not ignore paths that do not match exclude patterns', () => {
      const settings = new PluginSettings();

      expect(settings.isPathIgnored('notes/regular.md')).toBe(false);
    });

    it('should match the default exclude patterns case-insensitively', () => {
      const settings = new PluginSettings();

      expect(settings.isPathIgnored('drawings/Test.Excalidraw.md')).toBe(true);
    });

    it('should ignore paths matching exclude glob patterns', () => {
      const settings = new PluginSettings();
      settings.excludePaths = ['*.canvas.md', 'Archive/**/*.md'];

      expect(settings.isPathIgnored('a/b/board.canvas.md')).toBe(true);
      expect(settings.isPathIgnored('archive/2020/old.md')).toBe(true);
      expect(settings.isPathIgnored('notes/regular.md')).toBe(false);
    });

    it('should ignore paths outside include glob patterns', () => {
      const settings = new PluginSettings();
      settings.includePaths = ['Notes/*.md'];

      expect(settings.isPathIgnored('notes/a.md')).toBe(false);
      expect(settings.isPathIgnored('notes/sub/a.md')).toBe(true);
    });
  });

  describe('shouldConvertLinksOnModify', () => {
    it('should only convert on modify in the OnEveryModification mode', () => {
      const settings = new PluginSettings();

      settings.linkConversionMode = LinkConversionMode.OnExplicitCommand;
      expect(settings.shouldConvertLinksOnModify()).toBe(false);
      settings.linkConversionMode = LinkConversionMode.OnSaveCommand;
      expect(settings.shouldConvertLinksOnModify()).toBe(false);
      settings.linkConversionMode = LinkConversionMode.OnAutoSave;
      expect(settings.shouldConvertLinksOnModify()).toBe(false);
      settings.linkConversionMode = LinkConversionMode.OnEveryModification;
      expect(settings.shouldConvertLinksOnModify()).toBe(true);
    });
  });

  describe('shouldConvertLinksOnNavigation', () => {
    it('should convert on navigation in every mode except OnExplicitCommand', () => {
      const settings = new PluginSettings();

      settings.linkConversionMode = LinkConversionMode.OnExplicitCommand;
      expect(settings.shouldConvertLinksOnNavigation()).toBe(false);
      settings.linkConversionMode = LinkConversionMode.OnSaveCommand;
      expect(settings.shouldConvertLinksOnNavigation()).toBe(true);
      settings.linkConversionMode = LinkConversionMode.OnAutoSave;
      expect(settings.shouldConvertLinksOnNavigation()).toBe(true);
      settings.linkConversionMode = LinkConversionMode.OnEveryModification;
      expect(settings.shouldConvertLinksOnNavigation()).toBe(true);
    });
  });

  describe('shouldConvertLinksOnSave', () => {
    it('should never convert on save in the OnExplicitCommand mode', () => {
      const settings = new PluginSettings();
      settings.linkConversionMode = LinkConversionMode.OnExplicitCommand;

      expect(settings.shouldConvertLinksOnSave(false)).toBe(false);
      expect(settings.shouldConvertLinksOnSave(true)).toBe(false);
    });

    it('should convert on save in the OnSaveCommand mode only for a save command', () => {
      const settings = new PluginSettings();
      settings.linkConversionMode = LinkConversionMode.OnSaveCommand;

      expect(settings.shouldConvertLinksOnSave(false)).toBe(false);
      expect(settings.shouldConvertLinksOnSave(true)).toBe(true);
    });

    it('should convert on any save in the OnAutoSave mode', () => {
      const settings = new PluginSettings();
      settings.linkConversionMode = LinkConversionMode.OnAutoSave;

      expect(settings.shouldConvertLinksOnSave(false)).toBe(true);
      expect(settings.shouldConvertLinksOnSave(true)).toBe(true);
    });

    it('should not convert on save in the OnEveryModification mode since the modify handler covers it', () => {
      const settings = new PluginSettings();
      settings.linkConversionMode = LinkConversionMode.OnEveryModification;

      expect(settings.shouldConvertLinksOnSave(false)).toBe(false);
      expect(settings.shouldConvertLinksOnSave(true)).toBe(false);
    });
  });
});
