import { isMeetingId } from "@/lib/meetings/validation";

export type PendingAudioDeletion = {
  owner_id: string;
  meeting_id: string;
};

export type AudioCleanupDependencies = {
  getNextPending: () => Promise<{ task: PendingAudioDeletion | null; error: boolean }>;
  removeAudio: (path: string) => Promise<{ error: boolean }>;
  deletePending: (ownerId: string, meetingId: string) => Promise<{ error: boolean }>;
};

export async function processNextPendingAudioDeletion(dependencies: AudioCleanupDependencies) {
  const { task, error: queryError } = await dependencies.getNextPending();
  if (queryError) throw new Error("audio_cleanup_queue_unavailable");
  if (!task) return false;
  if (!isMeetingId(task.owner_id) || !isMeetingId(task.meeting_id)) {
    throw new Error("invalid_audio_cleanup_task");
  }

  const path = `${task.owner_id}/${task.meeting_id}/audio`;
  const { error: removeError } = await dependencies.removeAudio(path);
  if (removeError) throw new Error("audio_cleanup_storage_unavailable");

  const { error: deleteError } = await dependencies.deletePending(task.owner_id, task.meeting_id);
  if (deleteError) throw new Error("audio_cleanup_acknowledgement_unavailable");
  return true;
}
