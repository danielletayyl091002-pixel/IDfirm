/**
 * Slice 3F-B — shared types for the document UI surfaces.
 * Lightweight DTOs derived from the schema; no extra queries.
 */

export type FolderNode = {
  id: string;
  name: string;
  parentFolderId: string | null;
  systemDefault: boolean;
  projectId: string | null;
  children: FolderNode[];
};

export type DocCardRow = {
  id: string;
  displayName: string | null;
  originalFilename: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  thumbnailUrl: string | null;
  storagePath: string;
  receivedAt: string;
  routingStatus: string;
  associatedProjectId: string | null;
  folderId: string | null;
  sourceChannel: string;
};

export function docLabel(d: { displayName: string | null; originalFilename: string | null }): string {
  return d.displayName ?? d.originalFilename ?? "Untitled";
}

export function isImageMime(m: string | null | undefined): boolean {
  return (m ?? "").startsWith("image/");
}

export function isPdfMime(m: string | null | undefined): boolean {
  return (m ?? "").includes("pdf");
}
