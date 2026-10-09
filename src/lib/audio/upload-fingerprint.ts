type FingerprintFile = Pick<File, "name" | "type" | "size" | "lastModified">;

type FingerprintOptions = {
  endpoint?: string | null;
  metadata?: Record<string, string>;
};

export function createResumableUploadFingerprint(file: FingerprintFile, options: FingerprintOptions) {
  return Promise.resolve(JSON.stringify([
    "yezimimo-tus-v1",
    file.name,
    file.type,
    file.size,
    file.lastModified,
    options.endpoint ?? "",
    options.metadata?.bucketName ?? "",
    options.metadata?.objectName ?? "",
  ]));
}
