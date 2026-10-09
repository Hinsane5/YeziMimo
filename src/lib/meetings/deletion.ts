export type MeetingDeletionDependencies = {
  getMeeting: (ownerId: string, meetingId: string) => Promise<{
    audioPath: string | null;
    error: boolean;
    found: boolean;
  }>;
  removeAudio: (path: string) => Promise<{ error: boolean }>;
  deleteMeeting: (ownerId: string, meetingId: string) => Promise<{ error: boolean }>;
};

export type MeetingDeletionResult = "deleted" | "failed";

export async function deleteMeetingCompletely(
  dependencies: MeetingDeletionDependencies,
  ownerId: string,
  meetingId: string,
): Promise<MeetingDeletionResult> {
  const { audioPath, error: readError, found } = await dependencies.getMeeting(ownerId, meetingId);
  if (readError) return "failed";
  // A previous request may have completed the database deletion after audio cleanup.
  if (!found) return "deleted";

  const expectedAudioPath = `${ownerId}/${meetingId}/audio`;
  if (audioPath && audioPath !== expectedAudioPath) return "failed";

  // Always clean the canonical path, including an upload interrupted before it was attached.
  const { error: audioError } = await dependencies.removeAudio(expectedAudioPath);
  if (audioError) return "failed";

  const { error: deleteError } = await dependencies.deleteMeeting(ownerId, meetingId);
  return deleteError ? "failed" : "deleted";
}
