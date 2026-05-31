/**
 * App Bootstrap — Initializes all agents and starts the mock data pump.
 *
 * In Sprint 2, the Native JSBridge replaces MockSensorProvider as the data source.
 */
(function () {
  'use strict';

  // Wait for DOM + all scripts
  window.addEventListener('DOMContentLoaded', () => {
    // Initialize agents (they self-subscribe to EventBus)
    const mathAgent = new MathAgent();
    const musicAgent = new MusicAgent();
    const dashboard = new Dashboard();

    // Start mock sensor pump
    const mockSensor = new MockSensorProvider();
    mockSensor.start();

    // Expose for debugging / JSBridge passthrough
    window.__musicBox = {
      eventBus: EventBus,
      mathAgent,
      musicAgent,
      dashboard,
      mockSensor,
    };

    // Initial terminal message
    EventBus.publish('bus_log', {
      agent: 'System',
      message: '智能八音盒 v1.0 — Sprint 1: Pipeline & Math Agent verification.',
    });
    EventBus.publish('bus_log', {
      agent: 'System',
      message: 'Mock sensor pump started @ 1Hz. Waiting for state stabilization...',
    });

    // Set initial state
    dashboard.setState('sensing');

    console.log('[App] Smart Music Box initialized. Agents ready.');
  });
})();
