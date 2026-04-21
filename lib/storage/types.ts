export type UploadResult = {
  storagePath: string;   // opaque path stored on documents.storage_path
  sha256: string;
  sizeBytes: number;
};

export type SignedUrlResult = {
  url: string;
  expiresAt: Date;
};

export interface StorageProvider {
  readonly name: "disk" | "supabase";
  uploadFile(firmId: string, buffer: Buffer, mimeType: string, filename: string): Promise<UploadResult>;
  getSignedUrl(firmId: string, storagePath: string, ttlSeconds?: number): Promise<SignedUrlResult | null>;
  readFile(firmId: string, storagePath: string): Promise<Buffer | null>;
  deleteFile(firmId: string, storagePath: string): Promise<boolean>;
}
