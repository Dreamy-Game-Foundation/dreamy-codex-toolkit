# com.dreamy.core — Verified API Contract Card

- **Package:** `com.dreamy.core`
- **Verified Version / Commit:** `1.1.2` (`6e2d50d0ee6243c472fccd4cce08a7db9cb154b4`), Unity `6000.0`
- **Status:** `observed` (no known manifest drift; note `dreamy-template` may still pin `1.1.1` — check project `Packages/packages-lock.json`)
- **Runtime Assembly:** `Dreamy.Core.Runtime` (Editor assemblies: none)
- **Dependencies:** Dreamy: none | Third-party: none
- **Observed Capabilities:** `ServiceLocator`, `MyEventBus<T>`, `StateMachine`, Singleton variants, `AppLifecycle`, `AppTickService`, `DreamyLog`, extensions.
- **Tests Observed:** Runtime tests present in package.

## Wiring Rules
1. Always inspect the project's actual resolved `Packages/com.dreamy.core` source before invoking overloaded methods or generic constraints.
2. Keep `Dreamy.Core.Runtime` free of game-specific feature types; project glue belongs in `Assets/_Project`.
3. Never register transient scene objects as global persistent services without unregistering on scene unload/destroy.
