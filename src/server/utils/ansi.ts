const _noColor = !!process.env.NO_COLOR;
export const ansi = (code: string): string => (_noColor ? "" : code);
export const ANSI_BLUE = ansi("\x1b[38;2;66;133;244m");
export const ANSI_RED = ansi("\x1b[38;2;234;67;53m");
export const ANSI_YELLOW = ansi("\x1b[38;2;251;188;5m");
export const ANSI_GREEN = ansi("\x1b[38;2;52;168;83m");
export const ANSI_BOLD = ansi("\x1b[1m");
export const ANSI_RESET = ansi("\x1b[0m");
export const ANSI_GRAY = ansi("\x1b[90m");
