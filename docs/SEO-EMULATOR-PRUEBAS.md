# Entorno local de pruebas SEO con Firebase Emulator Suite

Este entorno usa únicamente el proyecto ficticio `demo-boralba-seo-optimization`,
Firestore y Authentication en `127.0.0.1`. No lee `.env`, credenciales ni datos de
producción. Las reglas están aisladas en `e2e/firebase-emulator/firestore.rules`;
no se despliegan ni sustituyen `firestore.rules`.

## Requisitos locales

Firebase CLI y Temurin JRE 17 se guardan fuera del repositorio, bajo
`%LOCALAPPDATA%\Temp\opencode`. El lanzador de Firebase es
`boralba-seo-emulator\node_modules\.bin\firebase.cmd`. No hace falta instalar
ningún paquete global ni cambiar el Java global del equipo.

## Iniciar y detener

En una PowerShell, desde la raíz del proyecto:

```powershell
$env:JAVA_HOME = "$env:LOCALAPPDATA\Temp\opencode\temurin17-jre\jdk-17.0.21.1+2-jre"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
& "$env:LOCALAPPDATA\Temp\opencode\boralba-seo-emulator\node_modules\.bin\firebase.cmd" emulators:start --project demo-boralba-seo-optimization --config e2e/firebase-emulator/firebase.json --only auth,firestore
```

Deja esa ventana abierta. En otra PowerShell, carga solo fixtures ficticios:

```powershell
$env:GCLOUD_PROJECT = "demo-boralba-seo-optimization"
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:18085"
$env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:19099"
node scripts/seed-seo-emulator.mjs
```

Para detener los emuladores, usa `Ctrl+C` en la primera ventana. Para iniciar
la aplicación conectada al emulador, en otra ventana:

```powershell
$env:VITE_USE_FIREBASE_EMULATORS = "true"
npm.cmd run dev -- --mode test --host 127.0.0.1 --port 5173
```

El acceso demo es `seo-admin@example.test` / `LocalTestOnly-2026`. No reutilices
esas credenciales fuera del emulador. La conexión local requiere el modo Vite
`test`, `DEV=true` y el indicador explícito. En un build de producción
`import.meta.env.DEV` es falso y el código de conexión local queda desactivado.

## Ejecutar la validación E2E aislada

Con los emuladores detenidos, primero compila el bundle de producción con el
indicador activado para confirmar que `DEV=false` lo desactiva:

```powershell
$env:VITE_USE_FIREBASE_EMULATORS = "true"
$env:VITE_FIREBASE_PROJECT_ID = "demo-boralba-seo-optimization"
.\node_modules\.bin\vite.cmd build
node e2e/firebase-emulator/verify-production-bundle.mjs
```

Después, inicia la prueba completa. `emulators:exec` inicia y detiene los dos
servicios automáticamente; el runner crea y cierra su servidor Vite local:

```powershell
$env:JAVA_HOME = "$env:LOCALAPPDATA\Temp\opencode\temurin17-jre\jdk-17.0.21.1+2-jre"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
$env:VITE_USE_FIREBASE_EMULATORS = "true"
$env:VITE_FIREBASE_PROJECT_ID = "demo-boralba-seo-optimization"
& "$env:LOCALAPPDATA\Temp\opencode\boralba-seo-emulator\node_modules\.bin\firebase.cmd" emulators:exec --project demo-boralba-seo-optimization --config e2e/firebase-emulator/firebase.json --only auth,firestore "node e2e/firebase-emulator/seo-workflow.e2e.mjs"
```

El E2E vuelve a sembrar 24 categorías y productos completamente ficticios.
Comprueba aperturas directas de las 24 rutas, equivalencia entre categoría y
filtro, decisiones al cambiar de sesión, que la aprobación no escriba el
catálogo y que solo los campos aprobados se guarden. Finalmente genera las
páginas estáticas desde el endpoint REST del emulador (`127.0.0.1`), verifica
title, metadescripción, canonical local y enlaces internos, y simula un fallo
de sincronización para confirmar que no se sobrescribe el HTML válido.
`public/sitemap.xml` no se regenera y no se cambia.

## E2E de redirecciones y build completo con fixtures

Para validar el panel de redirecciones, sus 43 decisiones ficticias previas y
la importación de 46 propuestas de prueba, ejecuta:

```powershell
$env:JAVA_HOME = "$env:LOCALAPPDATA\Temp\opencode\temurin17-jre\jdk-17.0.21.1+2-jre"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
$env:VITE_USE_FIREBASE_EMULATORS = "true"
$env:VITE_FIREBASE_PROJECT_ID = "demo-boralba-seo-optimization"
& "$env:LOCALAPPDATA\Temp\opencode\boralba-seo-emulator\node_modules\.bin\firebase.cmd" emulators:exec --project demo-boralba-seo-optimization --config e2e/firebase-emulator/firebase.json --only auth,firestore "node e2e/firebase-emulator/redirects-workflow.e2e.mjs"
```

La suite comprueba importación/revisión, producto nuevo y actualizado,
comparación de características y variantes, incompatibilidades, acción humana
de relevancia y aprobación, preservación de decisiones y exportación de reglas.
El CSV se construye dentro del test: no se incluye el CSV privado investigado.

El build completo requiere un catálogo sincronizado. Sin `.env` local, la
generación estática se detiene intencionadamente si el sitemap contiene rutas
de producto/categoría pero no se configuró la sincronización. No se debe
desactivar esa comprobación. Para probar el build con datos ficticios aislados:

```powershell
$env:JAVA_HOME = "$env:LOCALAPPDATA\Temp\opencode\temurin17-jre\jdk-17.0.21.1+2-jre"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
$env:VITE_USE_FIREBASE_EMULATORS = "true"
$env:VITE_FIREBASE_PROJECT_ID = "demo-boralba-seo-optimization"
& "$env:LOCALAPPDATA\Temp\opencode\boralba-seo-emulator\node_modules\.bin\firebase.cmd" emulators:exec --project demo-boralba-seo-optimization --config e2e/firebase-emulator/firebase.json --only auth,firestore "node scripts/build-seo-emulator.mjs"
```

El script exige ambos emuladores en loopback y siembra fixtures. Genera el
sitemap usando solo el catálogo ficticio, compila el bundle en modo producción
sin variables de Firebase/emulador y después genera las rutas estáticas desde
el emulador. No cambia configuración de producción ni modifica el sitemap
versionado. Verifica además que el bundle no contenga endpoints de emulador.

## Reglas de seguridad para pruebas

Los tests deben ejecutar primero:

```powershell
$env:VITE_FIREBASE_PROJECT_ID = "demo-boralba-seo-optimization"
node e2e/firebase-emulator/require-emulators.mjs
```

El guard comprueba el identificador de proyecto y que ambos puertos locales
acepten conexiones; si falta un emulador, la ejecución debe abortar. No se
implementa fallback a Firebase real. No uses `firebase deploy` con esta
configuración ni cargues datos reales.
