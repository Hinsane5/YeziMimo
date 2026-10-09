export function isMissingStorageObjectError(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const storageError = error as { code?: string; status?: number; statusCode?: string };
  return storageError.status === 404 || storageError.statusCode === "404" ||
    storageError.code === "NoSuchKey" || storageError.code === "not_found";
}
