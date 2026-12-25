import type { CanvasReference } from '@mnaoumov/obsidian-lib/reference';
import type {
  FrontmatterLinkCache,
  ReferenceCache
} from 'obsidian';

import { LinkSyntax } from '@mnaoumov/obsidian-lib/link';
import {
  describe,
  expect,
  it
} from 'vitest';

import { getLinkSyntaxForReference } from './frontmatter-wikilink-syntax.ts';

const FRONTMATTER_WIKILINK: FrontmatterLinkCache = { key: 'base', link: 'table.base', original: '[[table.base]]' };
const FRONTMATTER_MARKDOWN_LINK: FrontmatterLinkCache = { key: 'base', link: 'table.base', original: '[table](table.base)' };
const CANVAS_WIKILINK: CanvasReference = { ...FRONTMATTER_WIKILINK, isCanvas: true, nodeIndex: 0, type: 'text' };
const BODY_WIKILINK: ReferenceCache = {
  link: 'table.base',
  original: '[[table.base]]',
  position: {
    end: { col: 14, line: 0, offset: 14 },
    start: { col: 0, line: 0, offset: 0 }
  }
};

describe('getLinkSyntaxForReference', () => {
  it('should keep a frontmatter wikilink a wikilink while the setting is off', () => {
    expect(getLinkSyntaxForReference({
      linkSyntax: LinkSyntax.Markdown,
      reference: FRONTMATTER_WIKILINK,
      shouldConvertFrontmatterWikilinksToMarkdown: false
    })).toBe(LinkSyntax.Wikilink);
    expect(getLinkSyntaxForReference({
      linkSyntax: null,
      reference: FRONTMATTER_WIKILINK,
      shouldConvertFrontmatterWikilinksToMarkdown: false
    })).toBe(LinkSyntax.Wikilink);
  });

  it('should leave a frontmatter wikilink to the run syntax when the setting is on', () => {
    expect(getLinkSyntaxForReference({
      linkSyntax: LinkSyntax.Markdown,
      reference: FRONTMATTER_WIKILINK,
      shouldConvertFrontmatterWikilinksToMarkdown: true
    })).toBe(LinkSyntax.Markdown);
  });

  it('should leave a body link, a canvas link and a frontmatter markdown link to the run syntax', () => {
    for (const reference of [BODY_WIKILINK, CANVAS_WIKILINK, FRONTMATTER_MARKDOWN_LINK]) {
      expect(getLinkSyntaxForReference({
        linkSyntax: LinkSyntax.Markdown,
        reference,
        shouldConvertFrontmatterWikilinksToMarkdown: false
      })).toBe(LinkSyntax.Markdown);
    }

    expect(getLinkSyntaxForReference({
      linkSyntax: null,
      reference: FRONTMATTER_MARKDOWN_LINK,
      shouldConvertFrontmatterWikilinksToMarkdown: false
    })).toBeNull();
  });
});
