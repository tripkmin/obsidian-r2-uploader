import { App, TFile, normalizePath } from 'obsidian';
import * as path from 'path';

export const ACTION_PUBLISH = 'publish';

export interface ImageTag {
  originalText: string;
  altText: string;
  imagePath: string;
  start: number;
  end: number;
}

export default class ImageTagProcessor {
  private static readonly videoExtensionRegex =
    /\.(mp4|mov|m4v|webm|ogg|ogv|mkv|avi|mpeg|mpg|mpe|m2v|3gp|3g2)(?=($|[?#]))/i;

  static isVideoAsset(target?: string | null): boolean {
    if (!target) return false;
    let normalized = target;
    try {
      normalized = decodeURIComponent(target);
    } catch (_) {
      // ignore decode errors and use the raw string
    }
    return this.videoExtensionRegex.test(normalized.toLowerCase());
  }

  static extractImageTags(content: string): ImageTag[] {
    const imageTags: ImageTag[] = [];

    // Regular markdown image syntax: ![alt](path)
    const mdImageRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
    let match;

    while ((match = mdImageRegex.exec(content)) !== null) {
      const [originalText, altText, imagePath] = match;
      imageTags.push({
        originalText,
        altText,
        imagePath,
        start: match.index,
        end: match.index + originalText.length,
      });
    }

    // Obsidian wiki link syntax: ![[image.png]]
    const wikiImageRegex = /!\[\[([^\]]+)\]\]/g;
    while ((match = wikiImageRegex.exec(content)) !== null) {
      const [originalText, imagePath] = match;
      imageTags.push({
        originalText,
        altText: '', // Wiki links don't have alt text
        imagePath,
        start: match.index,
        end: match.index + originalText.length,
      });
    }

    return imageTags;
  }

  static resolveImagePath(
    imagePath: string,
    app: App,
    sourceFile: TFile
  ): TFile | null {
    const linked = app.metadataCache.getFirstLinkpathDest(imagePath, sourceFile.path);
    if (linked instanceof TFile) {
      return linked;
    }

    // Retain the attachment-folder fallback for links missing from the metadata cache.
    const vault = app.vault as App['vault'] & {
      config?: { attachmentFolderPath?: string };
    };
    const attachmentFolder = vault.config?.attachmentFolderPath ?? '';
    const candidate = imagePath.includes('/')
      ? imagePath
      : [attachmentFolder, imagePath].filter(Boolean).join('/');
    const resolvedPath = /^(?:\.\.?)(?:\/|$)/.test(candidate)
      ? path.posix.join(path.posix.dirname(sourceFile.path), candidate)
      : candidate;
    const file = vault.getAbstractFileByPath(normalizePath(resolvedPath));
    if (file instanceof TFile) {
      return file;
    }

    const imageName = path.posix.basename(imagePath);
    return vault.getFiles().find(file => file.name === imageName) ?? null;
  }

  static isLocalImage(imagePath: string): boolean {
    // Check if the image path is a local file (not a URL)
    return (
      !imagePath.startsWith('http://') &&
      !imagePath.startsWith('https://') &&
      !imagePath.startsWith('data:')
    );
  }

  static replaceImageTag(content: string, imageTag: ImageTag, newUrl: string): string {
    let newImageTag: string;

    const isVideo =
      ImageTagProcessor.isVideoAsset(imageTag.imagePath) ||
      ImageTagProcessor.isVideoAsset(newUrl);

    if (isVideo) {
      // Videos should render with HTML video tag so playback controls are available.
      newImageTag = `<video controls src="${newUrl}"></video>`;
      return (
        content.substring(0, imageTag.start) +
        newImageTag +
        content.substring(imageTag.end)
      );
    }

    // Check if it's a wiki link format
    if (imageTag.originalText.startsWith('![[') && imageTag.originalText.endsWith(']]')) {
      // Convert wiki link to markdown image
      newImageTag = `![](${newUrl})`;
    } else {
      // Regular markdown image
      newImageTag = `![${imageTag.altText}](${newUrl})`;
    }

    return (
      content.substring(0, imageTag.start) + newImageTag + content.substring(imageTag.end)
    );
  }

  static async getLocalImageFiles(
    vault: any,
    imageTags: ImageTag[]
  ): Promise<{ tag: ImageTag; file: TFile | null }[]> {
    const results: { tag: ImageTag; file: TFile | null }[] = [];

    for (const tag of imageTags) {
      if (this.isLocalImage(tag.imagePath)) {
        const file = vault.getAbstractFileByPath(tag.imagePath);
        results.push({ tag, file: file as TFile });
      } else {
        results.push({ tag, file: null });
      }
    }

    return results;
  }
}
