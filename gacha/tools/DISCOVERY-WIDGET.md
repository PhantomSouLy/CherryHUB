# Első nyitás rögzítése StreamElementsben

Az Auto Bridge változatlanul ötpercenként gyűjteményt küld. Ebből csak az első észlelés ismert. Név szerinti elsőséghez az alábbi adaptert az eredeti **privát nyitówidgetbe** kell illeszteni. A külön Data Bridge widgetbe ne kerüljön. A GitHubon nincs meg a ténylegesen futó sorsolókód, ezért a változóneveket a helyi widgethez kell igazítani.

1. Tesztoverlayben dolgozz, a widget JS és DATA tartalmáról legyen mentés. A teljes szezonban egyetlen, sorosított nyitó példány kezelje mindkét módot. Ne fusson párhuzamosan az editor, több OBS-forrás vagy egy régi overlay. Hiányos előzmények vagy párhuzamos írók mellett hagyd ki a név szerinti integrációt.
2. Aktiválás után, az első nyitás előtt az adminban hozz létre eseménykulcsot. Egyetlen alkalommal másolható ki a felületről. Az Auto Sync Key ettől független. Új kulcs a régit érvényteleníti. Szezonváltáskor új kulcs kell.
3. Másold be a discovery-widget.js tartalmát a JS elejére. A widget betöltésekor, a teljes gyűjtemény beolvasása után inicializáld egyszer. A projekt URL és a publikus kulcs az adott környezet konfigurációjából jön. A privát kulcs csak az elzárt OBS overlaybe kerülhet. Aki olvashatja az overlay forrását, eseményt is hamisíthat. Ne oszd meg a linket, kulcsot, widgetet vagy a DATA exportot. Service role, admin token és webhook nem szükséges.

```js
const captureDiscovery = createCherryDiscovery({
  url: projectUrl, publishableKey,
  season: Number(fieldData.discoverySeasonId), // belső ID, pl. Season 2 esetén 4
  eventKey: fieldData.discoveryEventKey
});
```

4. Hozz létre két privát mezőt a fenti nevekkel, vagy használd a saját privát konfigurációdat. Mindkét nyitási ágban a végleges nyertes kiválasztása UTÁN, de még a mapek módosítása ELŐTT készítsd el az eseményt. A példában a változók helyére a saját sorsolás adatai kerülnek. A Twitch azonosító szöveg legyen, a kártya azonosítója a katalógus szerinti szám, nem tömbindex.

```js
const commitDiscovery = captureDiscovery({
  cardId: chosenCard.id, twitchId: twitchUserId, displayName: twitchDisplayName,
  source: isPremium ? 'premium' : 'normal',
  revealedCardsByUser, revealedCountsByUser
});
// Itt marad változatlanul a meglévő jóváírás és mentés.
// Csak siker esetén, a következő sorsolás előtt:
void commitDiscovery();
```

5. Sikertelen, teszt-, battle-, visszajátszott vagy pusztán animált eseménynél ne hívd meg a commitot. Egy sikeres nyitás után az adapter ugyanazzal a tartalommal próbálkozik újra. Ismert tulajdonos, hiányzó Twitch ID vagy hiányos map esetén nem oszt pontot. A lapot a következő sikeres gyűjteményszinkron ettől még felfedi.
6. A szerver az első elfogadott rekordot őrzi meg. A korábban beérkező snapshot, megszakadt küldés, tíz percnél régebbi esemény vagy pontatlan óra miatt név nélküli maradhat egy felfedezés. Az adapter a privát widgetet tekinti az esemény forrásának, nincs külön Twitch-hitelesítés. A ranglistát csak a teljes eseménylánc tesztelése után kapcsold be.
