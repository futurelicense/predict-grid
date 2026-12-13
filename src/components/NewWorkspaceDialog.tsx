import { useEffect, useRef, useState, type FormEvent } from "react";
export function NewWorkspaceDialog({
  onCreate,
  onClose,
}: {
  onCreate: (name: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(
      new FormData(event.currentTarget).get("workspace-name") ?? "",
    ).trim();
    if (name.length < 2 || name.length > 80) {
      setError("Enter a workspace name between 2 and 80 characters.");
      return;
    }
    try {
      onCreate(name);
      onClose();
    } catch {
      setError(
        "Unable to create or open this workspace. Check browser storage and try again.",
      );
    }
  }
  return (
    <dialog
      ref={dialog}
      className="workspace-dialog"
      aria-labelledby="new-workspace-title"
      aria-describedby="new-workspace-description"
      onCancel={onClose}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <h2 id="new-workspace-title">Create new workspace</h2>
        <p id="new-workspace-description">
          Start with no projects, simulation runs, feed results, or AI
          explanations. Your other workspaces remain available in the workspace
          switcher.
        </p>
        <div className="field">
          <label htmlFor="workspace-name">Workspace name</label>
          <input
            id="workspace-name"
            name="workspace-name"
            autoFocus
            required
            minLength={2}
            maxLength={80}
            placeholder="e.g. Client delivery review"
          />
        </div>
        <p className="workspace-dialog-note">
          This browser only. New workspaces do not include demo projects.
        </p>
        {error && (
          <p className="workspace-error" role="alert">
            {error}
          </p>
        )}
        <div className="workspace-dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" type="submit">
            Create workspace
          </button>
        </div>
      </form>
    </dialog>
  );
}
