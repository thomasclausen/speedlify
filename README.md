# Speedlify 2

Denne instans er migreret fra Speedlify 1 til [zachleat/speedlify2](https://github.com/zachleat/speedlify2), baseret på commit `b9b23d4e6eae601f717391e143922084e5a51ced`.

De fire eksisterende kategorier og alle 65 URL'er ligger nu i [`config/sites.js`](config/sites.js). Alle kategorier er aktive, også lokalt. Den gamle begrænsning, der kun målte Gotcha-kategorierne på en Netlify-instans med navnet `speedlify`, er fjernet. Opdateringsintervallet er fortsat 23 timer, og hver måling bruger medianen af tre Lighthouse-kørsler.

## Lokalt

Kræver Node 24, som også er angivet i `.nvmrc`.

```sh
npm ci
npm run measure -- --limit=5
npm start
```

Puppeteer henter Chrome ved installation. `npm run measure` vælger automatisk den hentede browser, medmindre `CHROME_PATH` allerede er sat.

```sh
npm run list                         # Vis websites og seneste måling
npm run measure -- --group=side-projects
npm run measure -- --url=https://thomasclausen.dk/ --runs=1 --force
npm run build                        # Rapport + statisk website i _site/
npm test                             # Upstream-tests og migrationstests
```

Målinger gemmes i `results/`, og `report.json` dannes ud fra dem. Buildet fungerer også før den første måling. `npm run clean` beskærer historik efter Speedlify 2's regler; det sletter ikke hele projektets output.

Kopiér eventuelt `.env.example` til `.env`. En valgfri `CRUX_API_KEY` tilføjer feltdata fra Chrome UX Report, herunder INP. Lighthouse og Axe fungerer uden en nøgle. `.env` skal ikke gemmes i Git.

## Netlify

`netlify.toml` bruger fortsat `npm run build-production` og publicerer `_site`.

Ved et produktionsbuild bliver gamle måledata først importeret. Derefter måles op til fem websites, med en samlet grænse på otte minutter. Resultaterne gemmes løbende; når tidsgrænsen nås, afsluttes måleprocessen og buildet fortsætter med de færdige resultater. Næste build vælger de websites, der trænger mest til en ny måling.

Deploy previews og lokale produktionsbuild springer målinger over. De bygger rapporten ud fra den historik, der er til rådighed. `npm run build` foretager heller ingen målinger.

Netlify-pluginet cacher `results/` og `logs/` mellem builds. Historikken kan også downloades som `/results.zip`. Brug `npm run build-production` for at generere dette arkiv lokalt. Ældre kategorilinks viderestilles til de nye `/group/.../`-sider.

Valgfrie miljøvariabler i Netlify:

| Variabel | Standard | Betydning |
| --- | --- | --- |
| `SPEEDLIFY_SITE_URL` | Netlifys `URL` | Offentlig adresse til metadata og embeds |
| `SPEEDLIFY_REPO_URL` | Dette GitHub-repository | Kildelink i brugerfladen |
| `SPEEDLIFY_MEASURE_LIMIT` | `5` | Maksimalt antal websites pr. build |
| `SPEEDLIFY_MEASURE_MINUTES` | `8` | Målebudget i minutter, større end 0 og højst 10 |
| `SPEEDLIFY_SKIP_MEASURE` | Ikke sat | Sæt til `1` for kun at bygge eksisterende data |
| `CRUX_API_KEY` | Ikke sat | Valgfri nøgle til feltdata |

Der er ingen GitHub Actions-plan fra upstream i denne instans. Målinger følger de produktionsbuilds, der udløses på Netlify. Et fast interval kræver derfor, at Netlify-builds udløses med det ønskede interval.

## Historik fra Speedlify 1

`npm run migrate:legacy` importerer filer fra `_data/results/` til `results/`. Det samme sker automatisk i Netlify-buildet, efter pluginet har gendannet den gamle cache. Importen kan køres flere gange, og originalerne beholdes. Scores konverteres fra 0–1 til 0–100; audits, som aldrig blev målt, forbliver ukendte.

`config/legacy-api-urls.json` bevarer de gamle `/api/<hash>.json`-adresser og URL-opslaget for denne instans. Importen gemmer desuden hashes for gamle redirect-destinationer i `results/*/legacy-api.json`. Speedlify 2's nye API ligger under `/api/site/` og `/api/group/`.

## Kildekode

Den nye buildkonfiguration er `buildawesome.config.js`. Den aktuelle Speedlify 2 bruger `@awesome.me/buildawesome` version `4.0.0-alpha.10`, som er upstream-projektets valgte version af Eleventys videreførelse. De tidligere `.eleventy.js`- og v1-skabeloner er erstattet af denne struktur.

Læs [upstreams dokumentation](docs/upstream-readme.md) om rapporter, rangering, historik, CrUX og komponenten `<speedlify2-score>`. Kommandoer og hosting i dette projekts README har forrang for upstream-eksemplerne.

MIT-licens; Speedlify 2 er udviklet af Zach Leatherman. Se `LICENSE.md`.
