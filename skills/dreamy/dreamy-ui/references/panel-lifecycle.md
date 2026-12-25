# Panel Lifecycle & Reopen Safety

## Symmetry Table
| Resource Acquired on Show / Bind | Required Cleanup on Hide / Unbind / Destroy |
|---|---|
| `Button.onClick` / UI events | `RemoveListener` or `RemoveAllListeners` (owned buttons only) |
| `MyEventBus<T>` / C# `event` | Exact matching unsubscribe on `OnDisable` / `OnHide` |
| `UniTask` async load / delay | Linked `CancellationTokenSource` cancelled & disposed on hide/destroy |
| `DOTween` transition | Kill prior tween before starting new one + `.SetLink(gameObject)` |
| Dynamic list prefab children | Pool or cleanly unbind+destroy before repopulating |

## Common Reopen Bugs to Catch
1. User taps a button twice rapidly while `AssetLoader` is loading panel prefab -> use in-flight guard in `PanelManager`/presenter.
2. Async reward fetch completes after user closed panel -> check `ct.IsCancellationRequested` AND `this != null && gameObject.activeInHierarchy` before touching UI widgets.
3. Cached panel retains previous player's badge/text on reopen -> always render from fresh presenter state snapshot on Show.
