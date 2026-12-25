import type { App as AppOriginal } from 'obsidian';

import {
  LinkPathFormat as LibraryLinkPathFormat,
  LinkSyntax as LibraryLinkSyntax
} from '@mnaoumov/obsidian-lib/link';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { App } from 'obsidian-test-mocks/obsidian';
import {
  beforeEach,
  describe,
  expect,
  it
} from 'vitest';

import type {
  GenerateMarkdownLinkExtendedOptions,
  LinkPathFormat,
  LinkSyntax
} from '../../api.d.ts';

import { toGenerateMarkdownLinkParams } from './generate-markdown-link-params.ts';

describe('toGenerateMarkdownLinkParams', () => {
  let app: AppOriginal;

  beforeEach(() => {
    app = App.createConfigured__().asOriginalType__();
  });

  it('should pass options without a syntax or a path format through unchanged, adding the app', () => {
    const options: GenerateMarkdownLinkExtendedOptions = {
      alias: 'alias',
      sourcePathOrFile: 'source.md',
      targetPathOrFile: 'target.md'
    };

    expect(toGenerateMarkdownLinkParams(app, options)).toStrictEqual({
      alias: 'alias',
      app,
      sourcePathOrFile: 'source.md',
      targetPathOrFile: 'target.md'
    });
  });

  it.each(Object.values(LibraryLinkSyntax))('should translate the link syntax %s to the library enum', (linkSyntax) => {
    const params = toGenerateMarkdownLinkParams(app, {
      linkSyntax: castTo<LinkSyntax>(linkSyntax),
      sourcePathOrFile: 'source.md',
      targetPathOrFile: 'target.md'
    });

    expect(params.linkSyntax).toBe(linkSyntax);
    expect(params.linkPathFormat).toBeUndefined();
  });

  it.each(Object.values(LibraryLinkPathFormat))('should translate the link path format %s to the library enum', (linkPathFormat) => {
    const params = toGenerateMarkdownLinkParams(app, {
      linkPathFormat: castTo<LinkPathFormat>(linkPathFormat),
      sourcePathOrFile: 'source.md',
      targetPathOrFile: 'target.md'
    });

    expect(params.linkPathFormat).toBe(linkPathFormat);
    expect(params.linkSyntax).toBeUndefined();
  });
});
