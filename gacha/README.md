> A jelenlegi fejlesztői ág dokumentációja és telepítési sorrendje a [Community Discovery leírásban](COMMUNITY-DISCOVERY.md) található. Az alábbi korábbi állapotleírás archív.

# Gacha Archive – UI / rarity foundation
Standalone static page at /gacha/. Season 1 is the first public archive (internal source season ID 3). Public season labels are source ID minus 2, including future seasons. Database keys, raw backups and image manifest paths intentionally keep their original source IDs. No homepage changes, credentials, Supabase calls or StreamElements integration.
- catalog.js: empty real card and collector arrays. Public safe records only.
- Six explicitly labeled preview cards demonstrate stars and effects; they are not real cards, never included in ranking/search.
- Cards: images in assets/cards/; CSS frame and stars are separate. 1–3 plain, 4 yellow glow, 5 white glow, 6 purple hologram. Mouse hover and touch drag tilt the complete rigid card (frame, stars and foil together); the artwork independently counter-rotates and shifts behind the frame. The stable button hitbox avoids transform feedback. On touch, drag anywhere on the card; scroll outside cards. Reduced motion respected.
- Global search defaults to users; submit opens Leaderboard or Card Database. Star filter and sort work on preview cards or real catalog. Leaderboard rank is computed before filtering. The share button currently shares archive URL.
- Existing Cherry art reused for previews, no new final card assets.

- Seasons derive from the catalog season index and all valid records (3+). Global search spans every season regardless of filters; card season and rarity selectors are local gallery filters; Top Leaderboard selects the ranking season. Search results show original per-season rank. Header uses copied homepage profile icon and local rounded font fallbacks. No footer text.

- Mobile navigation (<=760px): search is expandable and collapsed by default; Cards/Collectors show only their own content; Leaderboard retains its season selector and top ranks, Seasons retains archive summary below the season list. Switching views scrolls to the top. Desktop layout is unchanged.
