export function syncThemes(workspace?: string): Promise<void>
export function createTheme(
  name: string,
  workspace?: string,
  options?: { starter?: "canvas"; categories?: readonly string[] }
): Promise<void>
