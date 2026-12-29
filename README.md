# FitLocal

Aplicación móvil personal **100 % local-first** (PWA instalable en Android y escritorio) para control de nutrición, pasos, entrenamiento de fuerza (PPL), cardio híbrido y medidas corporales.

- **Privacidad total:** todos los registros viven exclusivamente en el dispositivo (`IndexedDB` con Dexie.js + `navigator.storage.persist()`). Sin backend ni base de datos en la nube.
- **Claves API opcionales:** Gemini API y USDA FoodData Central se configuran en Ajustes y se almacenan únicamente en `localStorage` (nunca se incluyen en respaldos JSON ni en el código). Open Food Facts funciona sin clave.
- **Portabilidad:** respaldo completo y restauración en `.json`, exportación `.csv` para Excel y capa `src/repositories/` desacoplada para futura migración a SQLite/Capacitor.

## Desarrollo local

```bash
npm install
npm test
npm run dev
```

## Compilar para producción

```bash
npm run build
```
