import type { Reference } from 'obsidian';

import {
  hasWikilinkSyntax,
  LinkSyntax
} from '@mnaoumov/obsidian-lib/link';
import { isCanvasReference } from '@mnaoumov/obsidian-lib/reference';
import { isFrontmatterLinkCache } from '@obsidian-typings/obsidian-public-latest/implementations';

/**
 * Params for {@link getLinkSyntaxForReference}.
 *
 * @typeParam TLinkSyntax - The run's syntax: `null` only where the run leaves the syntax to the inference.
 */
export interface GetLinkSyntaxForReferenceParams<TLinkSyntax extends LinkSyntax | null = LinkSyntax | null> {
  /**
   * The syntax the run would write, or `null` for `@mnaoumov/obsidian-lib`' own inference.
   */
  readonly linkSyntax: TLinkSyntax;

  /**
   * The reference about to be rewritten.
   */
  readonly reference: Reference;

  /**
   * The `shouldConvertFrontmatterWikilinksToMarkdown` setting.
   */
  readonly shouldConvertFrontmatterWikilinksToMarkdown: boolean;
}

/**
 * The syntax to write for one particular reference, given the syntax the run would otherwise write.
 *
 * A wikilink in a note's frontmatter keeps the wikilink syntax unless the setting says otherwise. Since
 * Obsidian 1.11 a markdown link in a property is indexed, rendered and renamed like a wikilink, but Bases
 * still reads it as text rather than a link value, so a filter comparing the property with a link (such as
 * `related == link("Note")`) drops a converted note from its table. Its path format is still converted,
 * since that keeps it a wikilink. A canvas reference is frontmatter-shaped without being frontmatter, so it
 * keeps the run's syntax.
 *
 * Every surface that rewrites an existing reference goes through this — the converter, the
 * automatic-conversion probe and the embed demoter — so they cannot disagree.
 *
 * @typeParam TLinkSyntax - The run's syntax, so a run with a syntax always gets one back.
 * @param params - See {@link GetLinkSyntaxForReferenceParams}.
 * @returns The syntax to write for this reference, or `null` to leave it to `@mnaoumov/obsidian-lib`' own inference.
 */
export function getLinkSyntaxForReference<TLinkSyntax extends LinkSyntax | null>(
  params: GetLinkSyntaxForReferenceParams<TLinkSyntax>
): LinkSyntax | TLinkSyntax {
  const { linkSyntax, reference } = params;
  if (params.shouldConvertFrontmatterWikilinksToMarkdown || !isFrontmatterLinkCache(reference) || isCanvasReference(reference)) {
    return linkSyntax;
  }

  return hasWikilinkSyntax(reference.original) ? LinkSyntax.Wikilink : linkSyntax;
}
