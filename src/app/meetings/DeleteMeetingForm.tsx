"use client";

import { deleteMeeting } from "@/app/meetings/actions";

export function DeleteMeetingForm({ meetingId }: { meetingId: string }) {
  return (
    <form
      action={deleteMeeting}
      onSubmit={(event) => {
        if (!window.confirm("Hapus data rapat ini? Tindakan ini tidak dapat dibatalkan.")) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="meetingId" value={meetingId} />
      <button className="danger-button" type="submit">Hapus rapat</button>
    </form>
  );
}
