import { AppTheme } from "@/lib/types/userPreferences";

export function appThemeToNextThemes(theme: AppTheme): string {
	if (theme === AppTheme.Light) return "light";
	if (theme === AppTheme.Dark) return "dark";
	return "system";
}
