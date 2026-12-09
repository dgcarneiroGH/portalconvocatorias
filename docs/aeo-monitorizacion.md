# Monitorización AEO — portalconvocatorias.es

Proceso mensual (~20 min) y trimestral (~45 min). Todo se ejecuta en local con scripts de `scripts/aeo/`; no interviene ningún LLM en los datos.

## Proceso mensual

Hacerlo los primeros días del mes (GSC tiene ~3 días de retraso).

1. **Ejecutar** (2-5 min de espera, sin intervención):
   ```bash
   npm run aeo
   ```
   Hace, en este orden: SERP Brave de las 20 queries → Search Console (últimos 28 días vs 28 anteriores) → GA4 (`ai_referral`, sesiones desde IA, orgánicas) → bots IA desde logs de Netlify (si pasas el fichero) → `npm run check` + `npm run audit-aeo` → informe.
   - Con logs de Netlify: `npm run aeo -- --logs C:/ruta/logs.txt` (o `AEO_LOG_FILE` en `.env.aeo`).
   - Si un paso no tiene credenciales se omite y el informe lo avisa; el resto sigue.
2. **Leer `docs/reports/YYMM.md`** (5 min): primero *Alertas*, luego *Acciones prioritarias*.
3. **Ejecutar 1-2 acciones** de la lista (10-15 min). Son reglas deterministas sobre GSC/GA4 (empujar páginas en pos. 8-20, CTR bajo, fichas sin impresiones, queries sin página propia, landing de referrals IA).
4. **Anotar la acción hecha** en la línea "Acción del mes" del informe.
5. **Commit** de `docs/YYMM_aeo_tracking.csv`, `docs/data/YYMM_*.json` y `docs/reports/YYMM.md` (histórico para tendencias).

Opcional (5 min): 3 checks manuales de citación real en ChatGPT/Perplexity/Google AI solo para las long-tail que ya tengan impresiones en GSC. El método SERP siempre da `is_cited = no`.

### Qué hacer ante las alertas
| Alerta | Acción |
|---|---|
| Pipeline parado (>3 días) | Relanzar el pipeline de extracción. Prioridad máxima: la frescura anula el resto. |
| `check` / `audit-aeo` fallan | Corregir antes de desplegar (ver AGENTS.md). |
| Avisos de validación SERP | Revisar filas indicadas por `npm run aeo-summary`. |
| Sin datos de GSC | Revisar credenciales (ver Configuración). |

## Proceso trimestral (mar, jun, sep, dic)

`npm run aeo` detecta el trimestre y añade al informe la **tendencia de 3 meses** y una checklist manual. Pasos:

1. Ejecutar `npm run aeo` y leer la tabla *Tendencia trimestral*.
2. Aplicar la regla: si GSC y long-tail no suben tras 2 meses de mejoras, el cuello de botella es autoridad, no contenido → el trimestre se dedica a terceras partes.
3. Completar la checklist del informe (≈20 min): indexación en GSC, cobertura en Bing Webmaster, revisar `/metodologia/` y `/preguntas-frecuentes/` si cambió el pipeline.
4. **Una acción de terceras partes** (directorio de recursos públicos, mención en prensa local, enlace desde asociación u organismo). Es la palanca con mejor impacto para las queries head.
5. Rotar long-tail: la que lleve 3 meses con aparición pasa a mantenimiento; sustitúyela editando `docs/aeo_tracking_template.csv` con otra página real del portal.
6. Elegir 1-2 mejoras técnicas AEO para el trimestre.

## Configuración inicial (una sola vez)

1. **Cuenta de servicio de Google**: Google Cloud → habilitar *Search Console API* y *Google Analytics Data API* → crear cuenta de servicio → descargar JSON (guárdalo fuera del repo).
2. Añadir el email de la cuenta de servicio como usuario **Restringido** en Search Console (propiedad `portalconvocatorias.es`) y como **Lector** en GA4 (Admin → Acceso a la propiedad).
3. **Clave Brave Search API** (plan Free, 2.000 consultas/mes; el proceso usa 20).
4. Copiar `.env.example` a `.env.aeo` (ignorado por git) y rellenar `GOOGLE_APPLICATION_CREDENTIALS`, `GSC_SITE`, `GA4_PROPERTY_ID`, `BRAVE_API_KEY`.
5. **GA4 → Admin → Custom definitions**, crear dimensiones de evento: `ai_source` (parámetro `source`), `ai_path` (`path`), `ai_full_referrer` (`full_referrer`). Tardan 24-48 h en poblarse. Sin ellas `ga4-pull` falla en la parte de eventos.
6. Prueba: `npm run aeo -- --skip-check` y comprobar que no hay pasos omitidos.

## Qué mide cada fuente

| Fuente | Script | Mide | Límite |
|---|---|---|---|
| Brave SERP | `serp-check.js` | Recuperabilidad en buscador (proxy de lo que recuperan las IA) sobre 20 queries (15 head + 5 long-tail, `docs/aeo_tracking_template.csv`) | `is_cited` siempre `no`; dominios salen de la SERP, nunca de un LLM |
| Search Console | `gsc-pull.js` | Indicador adelantado: impresiones, clics, posición por página y query | Retraso ~3 días |
| GA4 | `ga4-pull.js` | Eventos `ai_referral` y sesiones con origen IA | Consent mode: subestima tráfico real; con <10 eventos usar solo números absolutos |
| Logs Netlify | `bots.js` | Visitas de GPTBot, OAI-SearchBot, ChatGPT-User, PerplexityBot, ClaudeBot, etc., por URL | Requiere exportar el log del periodo; reconoce formato de acceso común y JSON por línea |
| Repo | `report.js` | Frescura del pipeline y número de fichas | — |

Interpretación: sin impresiones en GSC no eres recuperable (trabajar enlaces, sitemap, autoridad); con impresiones pero sin citación, mejorar respuesta rápida/FAQ de esa página.

## Comandos sueltos

| Comando | Para qué |
|---|---|
| `npm run aeo` | Proceso completo. Flags: `--month YYMM`, `--logs ruta`, `--force` (rehacer SERP), `--skip-check`, `--quarter` |
| `npm run aeo:serp` / `aeo:gsc` / `aeo:ga4` / `aeo:bots` | Un solo paso |
| `npm run aeo:report` | Regenerar solo el informe con los datos ya descargados |
| `npm run aeo-summary` | Rollup y validación cruzada del CSV SERP (el informe lo usa) |

## Tracking automático de referrals IA (ya desplegado)

`static/js/ai-referrals.js` compara `document.referrer` con 13 plataformas de IA y hace `dataLayer.push({event:'ai_referral', source, path, full_referrer})`; gtag.js lo envía a GA4 (cargado desde `layouts/partials/ga4.html` con consent mode denegado por defecto). Verificación: abrir el sitio con `?debug_mode`, ver GA4 → DebugView y simular referrer `chatgpt.com`.

Fuentes (`source`): chatgpt, perplexity, claude, gemini, copilot, you, huggingface, mistral, phind, kagi_assistant, poe, duckassist, searchgpt.

## Cuándo escalar o parar

- 2 trimestres sin subida de impresiones GSC ni apariciones → invertir en terceras partes y contenido editorial original (estudios, guías) que las IA citen.
- Tráfico IA <1% del total y estable → priorizar SEO tradicional.

## Historial

| Fecha | Acción |
|---|---|
| 2026-07-28 | Versión inicial |
| 2026-10-05 | Rediseño: long-tail como KPI ganable, paso GSC, `aeo-summary` |
| 2026-11-04/05 | Método SERP estructural (Brave + dominios por código, sin LLM), CSV de 1 fila por query (20 queries) |
| 2026-12-09 | Automatización completa en local (`scripts/aeo/`): captura GSC/GA4/SERP/bots, informe con acciones priorizadas y tendencia trimestral. Proceso reducido a ~20 min/mes. Sustituidos el `.ods` de GA4 y el workflow N8N de SERP. |
| 2026-12-09 | Primer informe real (GSC 3.053 imp/62 clics). Títulos de ficha con beneficiario y año (`layouts/partials/grant-title.html`). Informe: canibalización por query, alerta de slugs con `_`, rotación de long-tail desde GSC; Brave pasa a "radar" y GSC a KPI principal. |
