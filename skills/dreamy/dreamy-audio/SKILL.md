---
name: dreamy-audio
description: Wire Dreamy Audio music, SFX, AudioKey catalogs, mixer buses, user volume settings and pooled playback without allocating per sound.
requires.packages: ["com.dreamy.audio"]
---

# Dreamy Audio

## Scope

Use for music, SFX, `AudioKey` catalogs, mixer bus routing, audio pooling, trigger components, and user mute/volume integration in projects with `com.dreamy.audio`.
**Hard gate:** Never hardcode raw clip paths or instantiate temporary `AudioSource` GameObjects per SFX; route through verified `com.dreamy.audio` pool/service and mixer buses.

## Decisions

- **Typed Keys & Catalogs:** Reference sounds by `AudioKey` / catalog entry rather than string filenames so missing clips fail validation early.
- **Feedback Follows Authority:** Trigger SFX from presenter/feedback listeners AFTER domain validation succeeds — never couple gameplay damage/economy truth to audio playback completion.
- **Pool & Cooldown Discipline:** Use `com.dreamy.audio` pooling and throttle rapid repeated SFX (bullet hits, coin ticks) so mobile voice limits and GC stay bounded.
- **Mixer & Settings Boundary:** Persist mute/volume settings through the settings owner and apply them to mixer buses at bootstrap and on setting change.

### C# Pattern (WRONG vs RIGHT)

```csharp
// WRONG: Allocates new GameObject per hit and bypasses user mixer volume
AudioSource.PlayClipAtPoint(hitClip, transform.position);

// RIGHT: Pooled playback via AudioKey on the SFX bus, triggered from feedback/presenter owner
_audioService.PlaySfx(hitAudioKey); // verify exact method name in Packages/com.dreamy.audio
```

## Verification

- Verify no `PlayClipAtPoint` or unmanaged `AudioSource` allocations were added on hot paths.
- Check mute/volume persistence across restart and EditMode/PlayMode audio tests when Unity is available.

## References

- `references/api-contract.md` — verified `com.dreamy.audio` v0.1.0 commit, assemblies, and test coverage.
