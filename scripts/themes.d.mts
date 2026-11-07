export function syncThemes(workspace?: string): Promise<void>
export function createTheme(
  name: string,
  workspace?: string,
  options?: { starter?: "classic" | "studio"; categories?: readonly string[] }
): Promise<void>
