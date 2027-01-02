import type { AbortSignalComponent } from '@mnaoumov/obsidian-lib/components/abort-signal-component';
import type { ConsoleDebugComponent } from '@mnaoumov/obsidian-lib/components/console-debug-component';
import type {
  ConvertLinkParams,
  GenerateMarkdownLinkParams
} from '@mnaoumov/obsidian-lib/link';
import type { CachedMetadataEx } from '@mnaoumov/obsidian-lib/metadata-cache';
import type {
  App,
  Reference
} from 'obsidian';

import { GenerateMarkdownLinkDefaultParamsComponent } from '@mnaoumov/obsidian-lib/components/generate-markdown-link-default-params-component';
import { LayoutReadyComponent } from '@mnaoumov/obsidian-lib/components/layout-ready-component';
import {
  isFileSystemTimeoutError,
  retryOnFileSystemTimeout
} from '@mnaoumov/obsidian-lib/file-system-timeout';
import {
  convertLink,
  extractReferenceFile
} from '@mnaoumov/obsidian-lib/link';
import {
  getReferences,
  parseMetadata
} from '@mnaoumov/obsidian-lib/metadata-cache';
import { isReferenceInHeading } from '@mnaoumov/obsidian-lib/reference';
import { abortSignalAny } from '@mnaoumov/typescript-lib/abort-controller';
import {
  convertAsyncToSync,
  invokeAsyncSafely
} from '@mnaoumov/typescript-lib/async';
import { SilentError } from '@mnaoumov/typescript-lib/error';
import {
  normalizeOptionalProperties,
  removeUndefinedProperties
} from '@mnaoumov/typescript-lib/object-utils';
import {
  TAbstractFile,
  TFile
} from 'obsidian';

import type { LinkConverter } from '../conversion/link-converter.ts';
import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';

import { getLinkSyntaxForReference } from '../conversion/frontmatter-wikilink-syntax.ts';
import { getLinkTargetExclusionPredicate } from '../conversion/link-target-exclusion.ts';
import { toGitHubHeadingAnchorLink } from '../github-heading-anchors/github-heading-anchor-link.ts';
import { GenerateMarkdownLinkPatchComponent } from '../link-generation/generate-markdown-link-extended-impl.ts';
import { LinkSuggestionPatchComponent } from '../link-generation/link-suggestion-patch-component.ts';
import { PropertyValueLinkSuggestionPatchComponent } from '../link-generation/property-value-link-suggestion-patch-component.ts';
import { EditorSaveFileCommandPatchComponent } from './patches/editor-save-file-command-patch-component.ts';
import { TextFileViewSavePatchComponent } from './patches/text-file-view-save-patch-component.ts';
import { WorkspaceOpenLinkTextPatchComponent } from './patches/workspace-open-link-text-patch-component.ts';

/**
 * How long a note whose conversion the busy vault did not allow waits before it is converted again.
 */
export const POSTPONED_CONVERSION_DELAY_IN_MILLISECONDS = 60_000;

interface BetterMarkdownLinksComponentConstructorParams {
  readonly abortSignalComponent: AbortSignalComponent;
  readonly app: App;
  readonly consoleDebugComponent: ConsoleDebugComponent;
  readonly linkConverter: LinkConverter;
  readonly pluginSettingsComponent: PluginSettingsComponent;
}

export class BetterMarkdownLinksComponent extends LayoutReadyComponent {
  private readonly abortSignalComponent: AbortSignalComponent;
  private readonly consoleDebugComponent: ConsoleDebugComponent;
  private readonly linkConverter: LinkConverter;
  private readonly pluginSettingsComponent: PluginSettingsComponent;
  private readonly postponedConversionTimeoutIds = new Map<TFile, number>();
  private readonly processFileAbortControllers = new Map<TFile, AbortController>();
  private readonly saveCommandFilePaths = new Set<string>();

  public constructor(params: BetterMarkdownLinksComponentConstructorParams) {
    super(params.app);

    this.abortSignalComponent = params.abortSignalComponent;
    this.consoleDebugComponent = params.consoleDebugComponent;
    this.pluginSettingsComponent = params.pluginSettingsComponent;
    this.linkConverter = params.linkConverter;
  }

  public async handleNavigation(file: TFile): Promise<void> {
    this.abortSignalComponent.abortSignal.throwIfAborted();

    if (!this.pluginSettingsComponent.settings.shouldConvertLinksOnNavigation()) {
      return;
    }

    await this.processFile(file);
  }

  public async handleSave(file: TFile): Promise<void> {
    this.abortSignalComponent.abortSignal.throwIfAborted();

    const isSaveCommand = this.saveCommandFilePaths.delete(file.path);
    if (!this.pluginSettingsComponent.settings.shouldConvertLinksOnSave(isSaveCommand)) {
      return;
    }

    await this.processFile(file);
  }

  public markSaveCommand(path: string): void {
    this.saveCommandFilePaths.add(path);
  }

  public override onunload(): void {
    for (const file of this.postponedConversionTimeoutIds.keys()) {
      this.cancelPostponedConversion(file);
    }
    super.onunload();
  }

  protected override onLayoutReady(): void {
    this.addChild(
      new GenerateMarkdownLinkPatchComponent({
        app: this.app,
        fileManager: this.app.fileManager,
        pluginSettingsComponent: this.pluginSettingsComponent
      })
    );
    this.addChild(
      new GenerateMarkdownLinkDefaultParamsComponent({
        getDefaultParams: (): Partial<GenerateMarkdownLinkParams> => {
          const settings = this.pluginSettingsComponent.settings;
          // `removeUndefinedProperties`, because outside the forced modes `linkSyntax` and `linkPathFormat`
          // are absent (their `null` mapped to `undefined`) and these params are merged with `Object.assign`:
          // leaving a key in place would clobber a syntax another plugin's default-params function had set, instead of standing aside
          // for it.
          return removeUndefinedProperties(normalizeOptionalProperties<Partial<GenerateMarkdownLinkParams>>({
            isEmptyEmbedAliasAllowed: settings.shouldAllowEmptyEmbedAlias,
            linkPathFormat: settings.getGeneratedLinkPathFormat() ?? undefined,
            linkSyntax: settings.getGeneratedLinkSyntax() ?? undefined,
            shouldIncludeAttachmentExtensionToEmbedAlias: settings.shouldIncludeAttachmentExtensionToEmbedAlias,
            shouldUseAngleBrackets: settings.shouldUseAngleBrackets,
            shouldUseLeadingDotForRelativePaths: settings.shouldUseLeadingDotForRelativePaths,
            shouldUseLeadingSlashForAbsolutePaths: settings.shouldUseLeadingSlashForAbsolutePaths,
            titleProperty: settings.titleProperty
          }));
        }
      })
    );

    this.addChild(
      new LinkSuggestionPatchComponent({
        app: this.app,
        pluginSettingsComponent: this.pluginSettingsComponent
      })
    );
    this.addChild(
      new PropertyValueLinkSuggestionPatchComponent({
        app: this.app,
        pluginSettingsComponent: this.pluginSettingsComponent
      })
    );

    this.registerEvent(this.app.vault.on('modify', convertAsyncToSync(this.handleModify.bind(this))));

    this.addChild(
      new WorkspaceOpenLinkTextPatchComponent({
        app: this.app,
        betterMarkdownLinksComponent: this
      })
    );

    this.addChild(
      new TextFileViewSavePatchComponent({
        betterMarkdownLinksComponent: this
      })
    );

    this.addChild(
      new EditorSaveFileCommandPatchComponent({
        app: this.app,
        betterMarkdownLinksComponent: this
      })
    );
  }

  private cancelPostponedConversion(file: TFile): void {
    const timeoutId = this.postponedConversionTimeoutIds.get(file);
    if (timeoutId === undefined) {
      return;
    }

    window.clearTimeout(timeoutId);
    this.postponedConversionTimeoutIds.delete(file);
  }

  /**
   * Converts the note if any of its links differs from the configured format.
   *
   * @param file - The note.
   * @param abortSignal - Ends the conversion.
   */
  private async convertIfNeeded(file: TFile, abortSignal: AbortSignal): Promise<void> {
    const shouldNormalizeFileLinks = this.pluginSettingsComponent.settings.shouldNormalizeFileLinks;
    // The probe parses the note's own CONTENT rather than asking for its cached metadata, and that is a
    // correctness requirement rather than a performance choice. `getCacheSafe()` flushes every dirty
    // `MarkdownView` of the file first, and this probe runs on the automatic triggers — the save patch
    // reaches it while `TextFileView.save()` is still in flight. A plugin that rewrites the editor right
    // after the save (`Linter`'s `Lint on save` inserting YAML attributes is the reported case) then has its
    // insert saved a second time by us, one tick after it landed, which leaves Obsidian's properties
    // section in the editor rendering the frontmatter the file had BEFORE the insert — empty — until the
    // note is closed and reopened. See issue #40. A probe that only decides whether there is anything to
    // convert must not write, and this one now cannot: parsing the content answers the same question with
    // no view, no cache and no save involved. The conversion itself still flushes, because a rewrite that
    // did not would be clobbered by the editor's own next save.
    const content = await retryOnFileSystemTimeout({
      abortSignal,
      operationFunction: () => this.app.vault.cachedRead(file),
      operationName: `Read '${file.path}'`
    });
    abortSignal.throwIfAborted();

    const cache = await parseMetadata(this.app, content, {
      shouldParseExternalLinks: shouldNormalizeFileLinks,
      shouldParseFrontmatterExternalLinks: shouldNormalizeFileLinks,
      shouldParseMultiValueFrontmatterExternalLinks: shouldNormalizeFileLinks
    });
    abortSignal.throwIfAborted();
    const links = getReferences({ cache });
    const settings = this.pluginSettingsComponent.settings;
    // The same path params `LinkConverter` writes with. A probe that asked for less would answer "no
    // change needed" for a link the converter would have rewritten — a forced relative format with the
    // leading dot on being exactly that case — and the automatic modes would then never fire.
    const linkPathFormatParams = settings.buildLinkPathFormatParams(settings.getLinkPathFormat());
    // A link inside a heading, or one whose target `excludeLinkTargetPaths` matches, is skipped exactly as
    // `LinkConverter` skips it. A probe that counted it would report a change the converter then declines,
    // and re-run a no-op conversion on every save.
    const shouldSkipReference = getLinkTargetExclusionPredicate({ app: this.app, settings, sourceFile: file });
    const needsInternalConversion = links.some((link) => {
      if (isReferenceInHeading(link, cache) || shouldSkipReference?.(link)) {
        return false;
      }

      const convertedLink = convertLink(normalizeOptionalProperties<ConvertLinkParams>({
        app: this.app,
        linkSyntax: getLinkSyntaxForReference({
          linkSyntax: settings.getLinkSyntax(),
          reference: link,
          shouldConvertFrontmatterWikilinksToMarkdown: settings.shouldConvertFrontmatterWikilinksToMarkdown
        }),
        newSourcePathOrFile: file,
        reference: link,
        // As `LinkConverter` passes it: an existing link keeps its text, so the title-property default stays out.
        titleProperty: '',
        ...linkPathFormatParams
      }));
      // The heading-anchor pass LinkConverter runs after the syntax pass, applied to that pass's answer.
      const expectedLink = settings.shouldUseGitHubHeadingAnchors
        ? toGitHubHeadingAnchorLink({
          app: this.app,
          linkText: convertedLink,
          targetFile: extractReferenceFile({ app: this.app, reference: link, sourcePathOrFile: file })
        })
        : convertedLink;
      return link.original !== expectedLink;
    });
    const needsFileUrlNormalization = shouldNormalizeFileLinks && this.hasFileUrlLink(cache, shouldSkipReference);
    if (needsInternalConversion || needsFileUrlNormalization) {
      await this.linkConverter.convertLinksInFile({
        abortSignal,
        file
      });
    }
  }

  /**
   * Converts the note, allowing for a note that is deleted or renamed meanwhile.
   *
   * The automatic triggers are all reactions to something that has already happened, so the note can be gone, or be
   * somewhere else, by the time the reaction runs.
   *
   * @param file - The note.
   * @param abortSignal - Ends the conversion.
   */
  private async convertOrFollowNote(file: TFile, abortSignal: AbortSignal): Promise<void> {
    // Obsidian changes `file.path` in place when it renames the note, which can happen during any wait below.
    const path = file.path;
    try {
      await this.convertIfNeeded(file, abortSignal);
    } catch (error) {
      if (isFileSystemTimeoutError(error)) {
        throw error;
      }

      abortSignal.throwIfAborted();
      // Asked before the wait below as well as after it, because the note can be renamed back during that wait.
      const wasRenamed = file.path !== path;
      const isGone = await this.isNoteGone(file, abortSignal);
      abortSignal.throwIfAborted();

      if (isGone) {
        return;
      }

      if (!wasRenamed && file.path === path) {
        throw error;
      }

      // Obsidian's file operations wait in one queue with the path they were queued with, so a read queued behind a
      // rename looks for the note at its old path. The note is still there and still unconverted, and a rename
      // triggers no conversion of its own, so it is processed again at its new path.
      await this.processFile(file);
    }
  }

  private async handleModify(file: TAbstractFile): Promise<void> {
    this.abortSignalComponent.abortSignal.throwIfAborted();

    if (!(file instanceof TFile) || !this.pluginSettingsComponent.settings.shouldConvertLinksOnModify()) {
      return;
    }

    await this.processFile(file);
  }

  private hasFileUrlLink(cache: CachedMetadataEx, shouldSkipReference: ((reference: Reference) => boolean) | null): boolean {
    const externalLinks = [
      ...(cache.externalLinks ?? []),
      ...(cache.frontmatterExternalLinks ?? []),
      ...(cache.multiValueFrontmatterExternalLinks ?? [])
    ];
    return externalLinks.some((externalLink) =>
      externalLink.parseLinkResult.isFileUrl
      && !isReferenceInHeading(externalLink, cache)
      && !shouldSkipReference?.(externalLink)
    );
  }

  /**
   * Checks whether a note whose conversion failed no longer exists, in which case there is nothing left to convert.
   *
   * `file.deleted` alone does not tell: a file removed outside Obsidian is marked only when Obsidian notices. A file
   * missing at a path the note has left meanwhile does not tell either: the check waits in the same queue as a rename.
   *
   * @param file - The note.
   * @param abortSignal - Ends the wait.
   * @returns Whether the note is gone.
   */
  private async isNoteGone(file: TFile, abortSignal: AbortSignal): Promise<boolean> {
    if (file.deleted) {
      return true;
    }

    const path = file.path;
    const isFilePresent = await retryOnFileSystemTimeout({
      abortSignal,
      operationFunction: () => this.app.vault.adapter.exists(path),
      operationName: `Look for '${path}'`
    });
    return !isFilePresent && file.path === path;
  }

  /**
   * Converts a note again later. Nobody asked for an automatic conversion by hand, so a vault that stays busy through
   * every retry is not reported as an error: the note is converted a minute later, or at its next trigger if that comes
   * first.
   *
   * @param file - The note.
   */
  private postponeConversion(file: TFile): void {
    if (this.isUnloaded()) {
      return;
    }

    this.cancelPostponedConversion(file);
    this.postponedConversionTimeoutIds.set(
      file,
      window.setTimeout(() => {
        this.postponedConversionTimeoutIds.delete(file);
        if (this.app.vault.getFileByPath(file.path) === file) {
          invokeAsyncSafely(() => this.processFile(file));
        }
      }, POSTPONED_CONVERSION_DELAY_IN_MILLISECONDS)
    );
  }

  private async processFile(file: TFile): Promise<void> {
    this.cancelPostponedConversion(file);
    this.processFileAbortControllers.get(file)?.abort(new SilentError(`File ${file.path} is already being processed`));
    this.processFileAbortControllers.delete(file);

    const suggestionContainer = activeDocument.querySelector<HTMLDivElement>('.suggestion-container');
    if (suggestionContainer?.isShown()) {
      return;
    }

    if (this.pluginSettingsComponent.settings.isPathIgnored(file.path)) {
      this.consoleDebugComponent.consoleDebug(`File ${file.path} is ignored in plugin settings, skipping`);
      return;
    }

    const processFileAbortController = new AbortController();
    this.processFileAbortControllers.set(file, processFileAbortController);
    const combinedAbortSignal = abortSignalAny(this.abortSignalComponent.abortSignal, processFileAbortController.signal);
    try {
      await this.convertOrFollowNote(file, combinedAbortSignal);
    } catch (error) {
      if (!isFileSystemTimeoutError(error)) {
        throw error;
      }
      this.postponeConversion(file);
    } finally {
      // A newer run of the same note has replaced this one's controller and still needs its own.
      if (this.processFileAbortControllers.get(file) === processFileAbortController) {
        this.processFileAbortControllers.delete(file);
      }
    }
  }
}
