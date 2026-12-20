/** Copy for the files kept on a person or a company. */

export type RecordFileTargetKind = "contact" | "company";

export type RecordFileTarget = {
  kind: RecordFileTargetKind;
  id: string;
};

export const RECORD_FILE = {
  title: "Files",
  add: "Add file",
  adding: "Uploading the file...",
  support: "You can add PDF, PNG, JPEG and CSV files up to 10 MB each.",
  empty: "No files yet.",
  download: "Download",
  remove: "Remove",
  removeTitle: "Remove this file?",
  removeConfirm: "Remove file",
  removeDescription: (name: string) => `This removes ${name} and deletes the stored file.`,
  uploaded: "File uploaded",
  uploadedDetail: "The file is on this record.",
  failed: "The file was not uploaded. Try again.",
  notConfigured: "File storage is not set up yet. Add the storage keys and try again.",
  removed: "File removed",
  removedDetail: "The file is gone from this record and storage.",
  removeFailed: "The file was not removed. Try again.",
  fileNotFound: "That file is not in this business.",
  recordNotFound: "That record is not in this business.",
  choose: "Choose a file to add.",
} as const;

/** The bucket is private, so every download is a short-lived signed link. */
export function recordFileHref(fileId: string): string {
  return `/files/${fileId}`;
}
