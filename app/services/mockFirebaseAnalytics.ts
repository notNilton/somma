const mockAnalyticsInstance = {
  logLogin: async (_params?: { method?: string }) => {},
  logEvent: async (_name: string, _params?: Record<string, any>) => {},
  logScreenView: async (_params?: { screen_name?: string; screen_class?: string }) => {},
  setAnalyticsCollectionEnabled: async (_enabled: boolean) => {},
};

const analytics = () => mockAnalyticsInstance;

export default analytics;
