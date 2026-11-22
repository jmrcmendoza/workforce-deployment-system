export const workspaceNavigationEvent = "workspace-navigate";

export function navigateWorkspace(address: string) {
  if (new URL(address, location.href).href !== location.href) {
    history.pushState(null, "", address);
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event(workspaceNavigationEvent));
  }
}
