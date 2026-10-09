export class AudioUploadRequestError extends Error {}

export function getAudioUploadFailureMessage(error: unknown) {
  if (error instanceof AudioUploadRequestError) return error.message;
  return "Unggahan terputus atau jaringan tidak tersedia. Periksa koneksi lalu coba lagi.";
}
