---
name: dreamy-core
description: Wire Dreamy Core ServiceLocator, MyEventBus<T>, StateMachine, AppLifecycle, AppTickService and DreamyLog at owner boundaries without leaf coupling.
requires.packages: ["com.dreamy.core"]
---

# Dreamy Core

## Scope

Use when wiring service registration/resolution, cross-feature `MyEventBus<T>` notifications, mutually exclusive `StateMachine` modes, or `AppLifecycle`/`AppTickService` lifetimes in projects with `com.dreamy.core`.
**Hard gate:** Do not introduce a service, event, or state machine where a direct owner-to-child call or simple boolean suffices. Verify installed `com.dreamy.core` source/version before citing exact method signatures.

## Decisions

- **Composition Root DI:** Resolve global services only at `GameInstaller`, feature roots, presenters, or high-level controllers. Pass explicit constructor/`Initialize(...)` dependencies to leaf UI items, projectiles, VFX, and pooled objects.
- **Direct Call vs EventBus:** Use direct calls for owned synchronous parent→child work. Use `MyEventBus<T>` only for decoupled cross-feature notifications with an explicit subscribe/unsubscribe owner.
- **Symmetric Cleanup:** Every `Subscribe`, tick registration, or state entry must have a matching `Unsubscribe`, unregister, or exit cleanup (including `OnDisable`/`OnDestroy` and scene unload).
- **Domain Reload Safety:** Reset static state or registrations via `[RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]` when Fast Enter Play Mode is enabled.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Leaf MonoBehaviour pulling global services in hot path / per instance
public class Projectile : MonoBehaviour {
    void OnHit() => ServiceLocator.Get<AudioService>().PlayHit(); // hidden coupling + per-leaf lookup
}

// RIGHT: Feature root resolves once and passes explicit collaborator/callback to leaf
public class Projectile : MonoBehaviour {
    private Action<Vector3> _onHit;
    public void Bind(Action<Vector3> onHit) => _onHit = onHit;
    public void ResetForPool() => _onHit = null;
}
```

## Verification

- Search diff for new `ServiceLocator.Get` calls and confirm every call sits at a composition/feature root or presenter (never in `Update`/leaf/pooled objects).
- Check duplicate registration, event re-subscription on reopen/pool reuse, and state exit cleanup.
- Run `dreamy-kit harness asmdef`, `dreamy-kit harness architecture-lint`, and compile/EditMode tests (or report exact degraded reason).

## References

- `references/api-contract.md` — verified `com.dreamy.core` v1.1.2 commit, assembly, and capability inventory.
- `references/service-locator.md` — root resolution boundaries & pool/leaf injection rules.
- `references/event-bus.md`, `references/state-machine.md`, `references/app-lifecycle.md`, `references/tick-service.md` — read only when touching that primitive.
