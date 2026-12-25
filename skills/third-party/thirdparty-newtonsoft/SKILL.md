---
name: thirdparty-newtonsoft
description: Use Newtonsoft.Json safely in Unity IL2CPP/AOT builds with explicit DTOs, [Preserve] stripping protection, deterministic settings and schema versioning.
requires.packages: ["com.unity.nuget.newtonsoft-json"]
---

# Third-Party: Newtonsoft.Json

## Scope

Use for JSON serialization/deserialization in Unity (`com.unity.nuget.newtonsoft-json`), including `com.dreamy.dataconfig` tables, `com.dreamy.datasave` payloads, and remote config DTOs.
**Hard gate:** Never use `TypeNameHandling.Auto`/`All` on untrusted or player-editable JSON (security & refactor hazard), and always protect DTO constructors/properties against IL2CPP Managed Code Stripping (`[Preserve]` / `link.xml`)!

## Decisions

- **IL2CPP / AOT Stripping Safety:** Mark serialized DTO classes and parameterless constructors with `[UnityEngine.Scripting.Preserve]` (or declare assembly preservation in `link.xml`) so Release IL2CPP builds do not crash at runtime with `MissingMethodException`.
- **Explicit Shared `JsonSerializerSettings`:** Use explicit deterministic settings (invariant culture, explicit `NullValueHandling`, explicit `JsonProperty("snake_case")` names) — never rely on implicit global `JsonConvert.DefaultSettings` mutated by another package.
- **Keep UnityEngine Types Out of JSON DTOs:** Do not serialize `MonoBehaviour`, `Transform`, or raw `Vector3` directly (causes reference loops/bloat); map to plain C# structs/DTOs.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Relies on C# property name + unpreserved private setter (breaks on rename & IL2CPP stripping!)
public class SaveDto { public int Coins { get; private set; } }

// RIGHT: Explicit JsonProperty + [Preserve] + parameterless constructor for IL2CPP safety
[UnityEngine.Scripting.Preserve]
public sealed class SaveDto {
    [JsonProperty("coins")] public int Coins { get; set; }
    [UnityEngine.Scripting.Preserve] public SaveDto() {}
}
```

## Verification

- Add pure C# / EditMode round-trip + missing-field + unknown-field JSON tests.
- Flag IL2CPP stripping risk explicitly when adding new DTO assemblies without `link.xml` / `[Preserve]`.

## References

- `compatibility/third-party.json` — verified Newtonsoft.Json package baseline.
- Pair with `dreamy-dataconfig` and `dreamy-datasave`.
