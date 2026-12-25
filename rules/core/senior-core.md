# core.senior-core

Prefer the simplest concrete design that preserves ownership, dependency direction, lifecycle correctness, testability, and required behavior.

For each important state, resource, or behavior, identify who creates it, mutates it, disposes or cancels it, persists it, publishes changes, and decides transitions.

Keep dependencies pointing toward stable owners and lower-level abstractions: Foundation -> Pure C# Domain -> Feature Services -> Presentation / Composition Root. Runtime code must not depend on Editor code, reusable packages must not depend on concrete game-project code, and feature cycles require redesign.

Separate pure C# domain logic (business math, transactions, state guards, config parsing, save migrations) from thin `MonoBehaviour` shells so core behavior is deterministically testable in EditMode without scenes or singletons.

Use SOLID as a diagnostic, not a demand for more types. Interfaces, factories, providers, and extension points are justified only by a real boundary (persistence, I/O, clock, SDKs, platform, or a test seam cheaper than testing the concrete type).

Apply KISS, YAGNI, and pragmatic DRY: do not duplicate business knowledge, but allow local syntax duplication when abstraction would couple unrelated concepts.

Prefer composition when behaviors vary independently. Use inheritance only when the subtype is genuinely substitutable under the same observable contract.

Prefer small cohesive files for distinct owners, behaviours, data models, presenters, validators, or editor/runtime boundaries. Keep closely coupled code together, but do not merge unrelated responsibilities into one large file only for convenience.

Enforce Unity 6 production hygiene: symmetric subscribe/unsubscribe and CTS/tween cleanup, zero-GC hot paths (`Update`/`FixedUpdate`), Domain Reload safety for any static state (`RuntimeInitializeOnLoadMethod(SubsystemRegistration)`), and explicit `.meta`/serialization preservation.

Introduce a pattern only after naming the concrete force, the simpler option, why that option is insufficient, the complexity added, and the verification path.

Verify behavior with static harness checks, compile, tests, project inspection, build evidence, or diff review before claiming the design is supported, tested, or complete.
