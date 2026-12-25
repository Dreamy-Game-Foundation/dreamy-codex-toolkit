---
name: unity-profiling
description: Drive Unity CPU, GPU, GC, UI rebuild, physics and mobile thermal optimization strictly from measured before/after profiling evidence.
---

# Unity Profiling

## Scope

Use for diagnosing frame drops, GC spikes, UI Canvas rebuilds, draw-call/overdraw bottlenecks, physics spikes, loading stalls, and mobile thermal throttling.
**Hard gate:** **Measure before optimizing.** Never claim a performance improvement from static speculation; record baseline device/scene metrics, change one dominant bottleneck at a time, and capture matching after metrics.

## Decisions

- **Isolate the Dominant Bottleneck:** Distinguish CPU Main Thread (`Update`, GC.Alloc, `Canvas.BuildBatch`, `Physics.Simulate`), Render Thread/GPU (overdraw, fill rate, shadow cascades, batch count), and Loading/IO (shader warmup, synchronous Addressables/JSON parse).
- **Profile on Target Hardware:** Editor profiling includes Editor overhead and lacks mobile thermal/memory limits — use Development Build + Autoconnect Profiler on representative Android/iOS devices for real budgets.
- **Instrument Narrowly:** Wrap suspect systems with `ProfilerMarker` (`using (_marker.Auto())`) instead of `Debug.Log` timing loops (which allocate strings and skew measurements).

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Allocates strings on every frame and distorts frame timings
Debug.Log($"AI tick took {sw.ElapsedMilliseconds}ms");

// RIGHT: Zero-alloc Unity ProfilerMarker visible in Unity Profiler Timeline
private static readonly ProfilerMarker s_AiTickMarker = new("Game.AI.Tick");
using (s_AiTickMarker.Auto()) { TickAgents(); }
```

## Verification

- Record scene, device/OS, build mode (IL2CPP/Mono), and before/after frame time (p50/p95), GC.Alloc/frame, and draw calls/batches.
- Report unmeasured device performance explicitly as unverified.

## References

- Pair with `unity-memory`, `unity-ui`, and `dreamy-mobile`.
