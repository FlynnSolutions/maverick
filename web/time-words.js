// Time in the words every page uses, so the same estimate never reads two ways.

/** How long ago `ms` (epoch) was; nothing for no time. */
export const age = (ms) => {
  if (!ms) return "";
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

/** The minutes, said as the estimate they are. */
export const about = (minutes) => minutes >= 60 ? `about ${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}` : `about ${minutes} min`;
