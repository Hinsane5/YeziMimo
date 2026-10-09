export type MeetingEditActionState = {
  ok: boolean;
  message: string;
};

export const initialMeetingEditActionState: MeetingEditActionState = { ok: false, message: "" };
