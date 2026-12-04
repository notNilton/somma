const memoryStorage = new Map<string, string>();

function getLocalStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {}
  return null;
}

const ExpoSecureStoreWeb = {
  AFTER_FIRST_UNLOCK: 0,
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  ALWAYS: 2,
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 3,
  ALWAYS_THIS_DEVICE_ONLY: 4,
  WHEN_UNLOCKED: 5,
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,

  getValueWithKeyAsync: async (key: string, _options?: any): Promise<string | null> => {
    const ls = getLocalStorage();
    return ls ? ls.getItem(key) : (memoryStorage.get(key) ?? null);
  },

  setValueWithKeyAsync: async (value: string, key: string, _options?: any): Promise<void> => {
    const ls = getLocalStorage();
    if (ls) {
      ls.setItem(key, value);
    } else {
      memoryStorage.set(key, value);
    }
  },

  deleteValueWithKeyAsync: async (key: string, _options?: any): Promise<void> => {
    const ls = getLocalStorage();
    if (ls) {
      ls.removeItem(key);
    } else {
      memoryStorage.delete(key);
    }
  },
};

export default ExpoSecureStoreWeb;
