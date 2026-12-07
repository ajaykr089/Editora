// Asks before something that cannot be undone, in an Editora alert dialog.
import { createAlertDialogManager } from "@editora/ui-core/runtime";

const dialogs = createAlertDialogManager();

export async function confirmDanger(title: string, description: string, confirmText: string): Promise<boolean> {
  const answer = await dialogs.confirm({ title, description, confirmText, cancelText: "Keep it", tone: "danger" });
  return answer.action === "confirm";
}
