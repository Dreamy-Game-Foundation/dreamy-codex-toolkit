# Dreamy Stack Vertical Slice Blueprint (Senior Unity Architecture)

Use this blueprint when implementing a complete feature (e.g. Shop, Upgrade, Daily Reward, Gacha, Battle Pass) around `com.dreamy.*` packages with zero spaghetti coupling and maximum EditMode testability.

## 1. Layer & Ownership Map

```text
[GameInstaller / Composition Root]  (com.dreamy.core: ServiceLocator registration ONLY here)
   ├── Static Catalog       -> com.dreamy.dataconfig   (immutable rows, keyed by stable string ID)
   ├── Persistent State     -> com.dreamy.datasave     (versioned envelope, atomic commit + migration)
   ├── Asset Loading        -> com.dreamy.assets       (AssetLoader with explicit feature/panel owner)
   ├── Domain Service       -> Assets/_Project/Features/<Name>/Domain/<Name>Service.cs
   │                           (PURE C#, constructor-injected deps, ZERO MonoBehaviour/ServiceLocator!)
   ├── Presenter            -> Assets/_Project/Features/<Name>/Presentation/<Name>Presenter.cs
   │                           (bridges Domain Service <-> UIPanel + Audio/Feedback cues)
   └── View / UIPanel       -> Assets/_Project/Features/<Name>/Presentation/<Name>Panel.cs
                               (renders ViewState DTO, emits intent events, symmetric Show/Hide cleanup)
```

## 2. File Layout Convention (`Assets/_Project/Features/<Feature>/`)

```text
Assets/_Project/Features/Shop/
├── Shop.Runtime.asmdef        # References Dreamy.Core.Runtime, Dreamy.DataConfig.Runtime, ... (NO Editor!)
├── Domain/
│   ├── ShopOfferModel.cs      # Immutable domain/view DTOs
│   └── ShopService.cs         # Pure C# business rules & atomic transaction
├── Presentation/
│   ├── ShopPanel.cs           # UIPanel view: bind/unbind, tween/CTS cleanup, zero save logic
│   └── ShopPresenter.cs       # Orchestrates ShopService + AssetLoader + Audio + Feedback
└── Tests/
    └── Shop.Tests.EditMode.asmdef  # Pure C# EditMode tests (fast, deterministic, no scene load)
```

## 3. Lifecycle & Failure Rules

1. **Bootstrap:** `GameInstaller` loads `DataConfig` + `Datasave` before constructing `ShopService`.
2. **Open Panel:** `PanelManager` opens `ShopPanel` -> `ShopPresenter.Bind(panel)` subscribes to view intents and pushes fresh `ShopViewState`.
3. **User Action:** User clicks Buy -> `ShopPanel` emits `OnBuyClicked(offerId)` -> `ShopPresenter` guards in-flight double-tap -> calls `ShopService.TryPurchase(offerId)` -> on success triggers `Audio` + `Feedback` + refreshes view; on failure shows error feedback without mutating save.
4. **Close/Destroy Panel:** `ShopPresenter.Unbind()` cancels CTS, kills DOTween sequences, unsubscribes all listeners, and releases any panel-owned asset handles.
5. **Domain Reload:** No mutable static singletons or unreset static C# events.
