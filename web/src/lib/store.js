// localStorage can be unavailable (private windows, blocked storage).
export const store = {
  get(key, fallback = null, area = 'localStorage') {
    try {
      return JSON.parse(window[area].getItem(`finiq.${key}`)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value, area = 'localStorage') {
    try {
      window[area].setItem(`finiq.${key}`, JSON.stringify(value));
    } catch {
      // Preferences are a convenience; losing them is harmless.
    }
  },
};
