export const DESKTOP_MIN_WIDTH = 1024;

export const isMacOS = () => {
  if (typeof navigator === 'undefined') return false;
  const platform =
    navigator.userAgentData?.platform ||
    navigator.platform ||
    navigator.userAgent ||
    '';
  return /mac/i.test(platform);
};

/**
 * Formats keyboard shortcut labels according to the current OS:
 * e.g. 'Ctrl+S' -> '⌘S' on macOS, 'Ctrl+S' on Windows/Linux.
 */
export const formatShortcut = (shortcut = '') => {
  if (!shortcut) return '';
  if (!isMacOS()) return shortcut;

  return shortcut
    .replace(/Ctrl\+/gi, '⌘')
    .replace(/Cmd\+/gi, '⌘')
    .replace(/Shift\+/gi, '⇧')
    .replace(/Alt\+/gi, '⌥')
    .replace(/Option\+/gi, '⌥');
};

export const getModifierLabel = () => (isMacOS() ? '⌘' : 'Ctrl');
