/** Inside a Claude page, links with a turn in them, downloads and direct connections are switched off. */
export const inClaude = () => !!(window as { claude?: unknown }).claude || /(^|\.)(claude\.ai|claudeusercontent\.com)$/.test(location.hostname);
