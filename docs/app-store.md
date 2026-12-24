# App de iPhone: TestFlight y App Store

Todo lo que hace falta para pasar de la rama `capacitor` a la app instalada, publicarla y sacar
actualizaciones. Los pasos marcados con **(tú)** necesitan tu cuenta de Apple o de GitHub.

| Paso | Estado (24/12/2026) |
|---|---|
| 1.1–1.4 Identificador, app, clave y secretos | Hecho. App **Tasks: tareas y lugares**, Apple ID `6812776586`, Team ID `APD54YM4F3` |
| 1.5 Compilación en TestFlight | Hecho. La 9 trae el widget, la 10 la acción de Atajos y la 12 apuntar sin abrir la app (§2.1) y la 13 el sonido de los avisos por hora |
| 1.6 Instalarla | Hecho |
| 1.7 App Group del widget | Hecho |
| 2 Probar en el iPhone | A grandes rasgos: «funciona medio decente». Widget, Siri, tres toques atrás y aviso al salir de un lugar, bien. Falta el resto de la lista |
| Unir `capacitor` con `main` | Hecho (17/09/2026). El Worker se despliega solo desde `main` |
| 6 Publicar en la App Store | Hecho. En la App Store desde el 27/09/2026: la 1.0 con la compilación 24, tras dos rechazos (§7 y §8) |
| 9 Actualizaciones | 1.9 publicada (compilación 63). La 2.0, las notas, en revisión desde el 24/12/2026 (compilación 77, §9.14) |

## 1. Primera compilación en TestFlight

### 1.1 Registrar el identificador de la app (tú)

[developer.apple.com/account](https://developer.apple.com/account) → *Certificates, Identifiers & Profiles* →
*Identifiers* → **+** → *App IDs* → *App*:

- Description: `Tasks`
- Bundle ID: **Explicit** → `io.github.diegomolinacatala.tasks`
- Capabilities: ninguna extra (los avisos son locales y Siri usa App Intents, que no piden permiso).

Anota también tu **Team ID**: *Membership details* → *Team ID* (10 caracteres).

### 1.2 Crear la app en App Store Connect (tú)

[appstoreconnect.apple.com](https://appstoreconnect.apple.com) → *Apps* → **+** → *New App*:

- Platform: iOS
- Name: `Tasks: tareas y lugares` (el nombre tiene que ser único en toda la App Store; si está
  cogido, prueba otra variante; el icono en el iPhone seguirá diciendo *Tasks*)
- Primary language: Spanish (Spain)
- Bundle ID: el del paso anterior
- SKU: `tasks-ios`
- User access: Full access

### 1.3 Clave de la API para GitHub Actions (tú)

App Store Connect → *Users and Access* → *Integrations* → *App Store Connect API* → *Team Keys* →
**Generate API Key**:

- Name: `GitHub Actions`
- Access: **Admin** (hace falta para que la nube cree el certificado de distribución)

Descarga el `.p8` (**solo se puede descargar una vez**) y copia el **Key ID** y el **Issuer ID**.

### 1.4 Secretos en GitHub (tú)

Los secretos van en el **entorno `produccion`** (Repo → *Settings* → *Environments* → `produccion` →
*Environment secrets*), que solo admite `main` y `capacitor`: así una rama de otro colaborador no puede
usarlos. Desde el 27/11/2026; antes estaban en el repo. La variable sigue en el repo (*Settings* → *Secrets
and variables* → *Actions* → *Variables*).

| Tipo | Dónde | Nombre | Valor |
|---|---|---|---|
| Secret | entorno `produccion` | `ASC_KEY_ID` | Key ID |
| Secret | entorno `produccion` | `ASC_ISSUER_ID` | Issuer ID |
| Secret | entorno `produccion` | `ASC_KEY_P8` | contenido completo del `.p8`, con las líneas `BEGIN` y `END` |
| Variable | repo | `APPLE_TEAM_ID` | Team ID |

Los secretos no aparecen en los registros ni llegan a los forks, aunque el repo sea público.
Después de pegarlo, borra el `.p8` del ordenador o guárdalo en un gestor de contraseñas.

### 1.5 Lanzar la compilación

*Actions* → **iOS** → *Run workflow* (el botón solo aparece porque el workflow ya está en `main`). También
firma y sube una compilación cada push a `main` o a `capacitor` que toque la app. Tarda unos 10 minutos;
después App Store Connect la procesa entre 5 y 30 minutos más.

A partir de ahí, cada push a `main` que toque la app sube una compilación nueva, y el día 1 de cada
dos meses se sube otra sola para que TestFlight no caduque (90 días).

Lo que pasó la primera vez, por si vuelve a aparecer:

- *"No profiles… Your team has no devices"*: firmar al archivar usa el modo desarrollo. El
  workflow archiva sin firmar y firma al exportar con el certificado de la nube.
- Correo **ITMS-90683** (*Missing purpose string*): alguna librería menciona una API de ubicación.
  Es un aviso: la compilación sirve, pero hay que corregirlo antes de publicar.

### 1.6 Instalarla (tú)

1. App Store Connect → la app → *TestFlight* → en la columna izquierda, **+** junto a
   *PRUEBAS INTERNAS* → nombre `Yo`, con distribución automática → **Crear**.
2. En el grupo: *Testers* → **+** → márcate → **Añadir**. En *Compilaciones*, si no está la
   última: **+** → elígela → **Añadir**.
3. En el iPhone, instala **TestFlight** desde la App Store. Si al abrirla pide **canjear un
   código**, abre en el iPhone el correo de invitación y pulsa *View in TestFlight*; en el
   ordenador, ese mismo botón enseña un código de 8 caracteres para escribirlo allí. Si no llega
   el correo, en el grupo pasa el ratón por tu fila de *Testers* → *Reenviar invitación*.
4. **Aceptar** → **Instalar**.
5. Antes de desinstalar la web de la pantalla de inicio: en la web, **···** → *Exportar copia* →
   compartir → *Guardar en Archivos*; en la app, **···** → *Importar copia* → ese fichero. No
   comparten almacenamiento.

> El dictado de la app necesita el Worker con el alta de dispositivos solo para dictar y el origen
> `capacitor://localhost`. Ya está desplegado, y el CI lo vuelve a desplegar en cada push a `main`
> que toque `worker/`.

### 1.7 App Group para el widget (tú)

La app y el widget comparten las tareas por un *App Group*. Apple tiene que conocerlo antes de que
GitHub Actions pueda firmar. En [developer.apple.com/account](https://developer.apple.com/account) →
*Certificates, Identifiers & Profiles* → *Identifiers*:

1. **Crear el grupo.** Botón **+** (junto al título *Identifiers*) → marca **App Groups** →
   **Continue** → *Description*: `Tasks`, *Identifier*: `group.io.github.diegomolinacatala.tasks` →
   **Continue** → **Register**.
2. **Dárselo a la app.** Arriba a la derecha, el desplegable que pone *App IDs* → vuelve a *App IDs*
   → pulsa **Tasks** (`io.github.diegomolinacatala.tasks`) → en la lista de *Capabilities* marca
   **App Groups** → en esa misma fila, **Configure** → marca `group.io.github.diegomolinacatala.tasks`
   → **Continue** → **Save** (arriba a la derecha) → si pregunta *Modify App Capabilities*,
   **Confirm**.
3. **Identificador del widget.** **+** → **App IDs** → **Continue** → **App** → **Continue**:
   - Description: `Tasks Widget`
   - Bundle ID: **Explicit** → `io.github.diegomolinacatala.tasks.widget`
   - Capabilities: marca **App Groups**

   **Continue** → **Register**. Después pulsa **Tasks Widget** en la lista → fila **App Groups** →
   **Configure** → marca el grupo → **Continue** → **Save** → **Confirm**.

Para comprobarlo: en *Identifiers*, con el desplegable en *App Groups* aparece el grupo; al abrir
**Tasks** y **Tasks Widget**, *App Groups* está marcado y dice *1 App Group*.

Si una compilación falla en *Firmar y subir a TestFlight* con *"No profiles for
'io.github.diegomolinacatala.tasks.widget' were found"* y *"Authentication failed"* (o con *"doesn't
include the com.apple.security.application-groups entitlement"*), falta alguno de estos pasos: la
clave de la API no puede crear el grupo ni asignarlo, solo los perfiles.

## 2. Qué probar en el iPhone

- [ ] Avisos: permiso, aviso por hora **con sonido** (desde la 13), botones *Hecha* y *+10 min*,
      resumen diario, número del icono.
- [ ] Lugares: crear uno desde Ajustes buscando «Mercadona»; «usar mi ubicación actual»; radio.
- [ ] Escribir *«comprar pan al pasar por mercadona»*: píldora *Al llegar a Mercadona*.
- [ ] Dictar *«recuérdame al llegar a la universidad que tengo que reunirme con José»* con la
      universidad sin guardar: se crea la tarea y se abre el editor del lugar.
- [x] Ir físicamente a un lugar guardado (o salir de él) y que salte el aviso con la app cerrada.
      Probado al salir; falta al llegar.
- [ ] Aviso de un lugar con varias tareas: al tocarlo se abren todas juntas.
- [x] Siri: *«Oye Siri, añade una tarea en Tasks»*.
- [ ] Apuntar sin abrir la app (§2.1): *«Oye Siri, apunta en Tasks»* → *«cena hoy a las 9 y
      recuérdamelo media hora antes»*. Siri responde *«Apuntada: Cena, hoy 21:00, 30 min antes»*, la
      app **no** se abre y el aviso suena a las 20:30 aunque no se abra en ningún momento.
- [ ] Lo mismo con el iPhone bloqueado.
- [ ] Atajo *Dictar tarea* (§2.1) desde tocar atrás, el botón de acción (si lo hay), la pantalla de
      bloqueo y el widget de Atajos: escucha al momento y apunta sin abrir la app.
- [ ] Tras apuntar así, el widget *Hoy* y el número del icono ya cuentan la tarea; al abrir la app
      está en su sitio una sola vez.
- [ ] Apuntar con la app abierta (tocar atrás mientras se usa): la tarea aparece en la lista.
- [ ] Tocar el aviso de una tarea apuntada con Siri con la app cerrada: se abre esa tarea.
- [ ] Mantener pulsado el icono: *Nueva tarea* enfoca la barra; *Agenda* abre la agenda.
- [x] Tres toques atrás: crear en **Atajos** un atajo con la acción *Nueva tarea* de Tasks, asignarlo
      en **Ajustes → Accesibilidad → Tocar → Tocar atrás → Triple toque** y que, con la app cerrada o
      desde otra app, se abra Tasks con el teclado fuera.
- [x] Widget: abrir la app una vez, añadir el widget *Hoy* (mantener pulsada la pantalla de inicio →
      **Editar** → **Añadir widget** → Tasks) y que salgan las tareas de hoy y las atrasadas en rojo.
- [ ] Tocar el círculo en el widget: se marca sin abrir la app; al abrirla, la tarea está hecha y su
      aviso ya no suena. Si se desmarca en el widget, al abrir la app su aviso vuelve a programarse.
- [ ] Tocar una tarea del widget abre esa tarea; el **+** abre la barra de escribir.
- [ ] Widget al día siguiente sin abrir la app: lo de ayer pasa a atrasado.
- [ ] **Pasar a hoy** (desde la 14): con algo atrasado, *Pasar a hoy* en la cabecera de
      *Atrasadas* lo sube a hoy (cada una arriba de su sección) con *Deshacer*; en la *Agenda*, cada
      día pasado con pendientes tiene el suyo.
- [ ] Widget con algo atrasado: sale **A hoy**. Tocarlo con la app cerrada: el widget las pasa a hoy
      sin abrir nada, y el aviso de una atrasada con hora (p. ej. ayer a las 17:00 con aviso 15 min
      antes) suena hoy a las 16:45 aunque no se abra la app. Al abrirla, están en *Hoy* una sola vez.
- [ ] Siri: *«Oye Siri, pasa lo atrasado a hoy en Tasks»* → *«2 tareas pasadas a hoy»*, sin abrir la
      app. Opcional, cada mañana sola (§2.2).
- [ ] Resumen diario con algo atrasado: mantener pulsado el aviso → *Pasar atrasadas a hoy*. Un aviso
      pospuesto a mañana (de una tarea de hoy) trae *Hecha*, *Pasar a hoy* y *+10 min*.
- [ ] **Importancia**: tocar **Aa** arriba; cada tarea cambia el asa por un número. Arrastrarlo hacia
      arriba agranda el título (vibra en cada punto) y hacia abajo lo encoge; tocarlo sube uno. En el
      panel de la tarea, la escala del 1 al 10. Al completarla vuelve al tamaño normal.
- [ ] Widget: las importantes salen más grandes; en la pantalla de bloqueo, las dos más importantes.
- [ ] **Aviso de cierre** (desde la 15): abrir la app una vez (registra los botones). Escribir
      *«prueba hoy a las HH:MM durante 5 minutos»* con una hora dentro de dos o tres minutos: la
      píldora dice *Hoy HH:MM–HH:MM* y la fila, el tramo. En el panel, la regla de *Duración* marca
      **5 min**, arriba *HH:MM → HH:MM* y debajo *A las … te pregunto si has acabado*.
- [ ] **Regla de la duración** (desde la 1.3): arrastrarla (vibra en cada paso de 5 min) sin que se
      mueva el panel; mantener el dedo al final: se llena el halo de oro, vibra y pasa a 4 h; seguir
      manteniendo, 8 h. Al soltar con algo corto vuelve a la de 2 h. A la izquierda del todo, sin
      duración; tocar la hora de acabar abre la rueda.
- [ ] Al acabar llega *«prueba / ¿Has acabado? · HH:MM–HH:MM»*. Mantenerlo pulsado: **Sí, hecha** y
      **Todavía no**. *Sí, hecha* **no abre la app**: el aviso se va, el número del icono baja y el
      widget la enseña tachada. Al abrir la app, la tarea está tachada.
- [ ] Repetirlo y pulsar **Todavía no** (tampoco abre la app): a los 15 min vuelve la pregunta, y en
      la app el tramo acaba 15 min después de cuando se respondió.
- [ ] Lo mismo con el **iPhone bloqueado**: desde la pantalla de bloqueo, mantener pulsado el aviso y
      pulsar **Sí, hecha**; no pide Face ID.
- [ ] Repetirlo y **tocar** el aviso sin mantenerlo: se abre la app con *¿Has acabado prueba?* y
      **Sí** abajo; tocarlo la tacha.
- [ ] Con la app cerrada a la fuerza: *Sí, hecha* desde el aviso la tacha igual (icono y widget al
      momento) y al abrir sigue tachada.
- [ ] Siri: *«Oye Siri, apunta en Tasks»* → *«reunión con Jorge mañana de 5 a 6»*: responde
      *«Apuntada: Reunión con Jorge, mañana 17:00–18:00»*.
- [ ] Exportar copia: se abre la hoja de compartir.
- [ ] Cerrar la app a la fuerza y volver: las tareas siguen ahí.

### 2.1 Apuntar sin abrir la app (tú, una vez)

iOS no deja a ninguna app encender el micrófono sin abrirse; quien escucha es el sistema (Siri o
*Dictar texto*) y Tasks recibe el texto en segundo plano. Con **Siri** no hay que preparar nada:
*«Oye Siri, apunta en Tasks»*. Para un solo gesto, un atajo:

1. App **Atajos** → pestaña *Atajos* → **+** arriba a la derecha.
2. Buscar la acción **Dictar texto** y tocarla. Tocar la flecha **›** de la acción y dejar *Idioma*
   en **Español (España)** y *Dejar de escuchar* en **Tras una pausa**.
3. Buscar **Añadir tarea** (de Tasks) y tocarla: queda *Apuntar [Texto dictado] en Tasks*. Si en vez
   de *Texto dictado* pone *Tarea*, tocar *Tarea* → **Texto dictado**.
4. Arriba, tocar el nombre → **Cambiar nombre** → `Dictar tarea`. En el mismo menú, **Elegir icono**
   → el micrófono. **OK**.

Dónde ponerlo:

- **Tocar atrás**: *Ajustes → Accesibilidad → Tocar → Tocar atrás → Doble toque* → *Dictar tarea*.
- **Botón de acción** (iPhone 15 Pro y posteriores): *Ajustes → Botón de acción* → deslizar hasta
  *Atajo* → **Elegir un atajo** → *Dictar tarea*.
- **Pantalla de bloqueo**: mantener pulsada la pantalla bloqueada → **Personalizar** → *Pantalla de
  bloqueo* → tocar el **−** de la linterna o de la cámara → **+** → buscar **Atajo** → elegirlo →
  *Dictar tarea*. Queda como botón abajo; se mantiene pulsado para lanzarlo.
- **Centro de control**: deslizar desde la esquina superior derecha → **+** arriba a la izquierda →
  **Añadir un control** → **Atajo** → *Dictar tarea*.
- **Widget**: mantener pulsada la pantalla de inicio → **Editar** → **Añadir widget** → **Atajos** →
  el pequeño → **Añadir**. Mantenerlo pulsado → **Editar widget** → *Atajo* → *Dictar tarea*.

### 2.2 Pasar lo atrasado a hoy cada mañana (opcional)

Lo que otras apps llaman *arrastrar lo pendiente*: que lo que quedó sin hacer amanezca en hoy.

1. App **Atajos** → pestaña **Automatización** → **+** → **Hora del día**.
2. Elegir la hora (p. ej. **7:00**) y **Diariamente**; marcar que se ejecute sin preguntar
   (**Ejecutar de inmediato**). **Siguiente**.
3. Buscar **Pasar atrasadas a hoy** (de Tasks) y tocarla. **OK**.

No abre la app: el widget, el número del icono y los avisos quedan al día solos.

## 3. Ficha de la App Store

| Campo | Valor |
|---|---|
| Nombre | Tasks: tareas y lugares |
| Subtítulo | Avisos por hora y al llegar |
| Categoría | Productividad |
| Edad | 4+ |
| URL de soporte | https://diegomolinacatala.github.io/tasks/soporte.html |
| URL de privacidad | https://diegomolinacatala.github.io/tasks/privacidad.html |
| Precio | Gratis, sin compras dentro de la app |
| Estado DSA (UE) | No comerciante |

**Palabras clave** (100 caracteres, sin marcas ajenas: Apple rechaza nombres de otras empresas):

```
recordatorios,pendientes,lista,compra,notas,bloc,rutinas,hábitos,dictado,agenda,widget,calendario
```

(97 caracteres. Desde la 2.0, «notas» y «bloc» en lugar de «ubicación»: «lugares» ya está en el nombre. Desde la 1.8, «compra» por la cesta, en lugar de «voz» y «siri»: «dictado» ya busca lo mismo. Hasta la 1.7:
`recordatorios,pendientes,lista,rutinas,hábitos,ubicación,dictado,voz,siri,agenda,widget,calendario`. Hasta la 1.1: `recordatorios,pendientes,lista,to-do,ubicación,lugar,dictado,voz,siri,agenda,semana,avisos`;
"lugar" y "avisos" ya están en el nombre y el subtítulo, que Apple también indexa.)

**Descripción** (desde la 2.0; ordenada como las capturas: primero lo que la hace distinta)

```
Apunta tus tareas como las dirías, sin configurar nada, y ten tus notas al lado. Sin cuentas: todo se queda en tu iPhone, salvo lo que tú decidas compartir, cifrado de punta a punta.

Escribe «cena con Carlota el viernes a las 9» y Tasks pone el día, la hora y el aviso. Escribe «comprar pan al pasar por Mercadona» y te avisa cuando llegas.

ESCRIBE O DICTA, COMO HABLAS
Una frase basta: el día, la hora, la duración y los avisos salen solos. Toca el micrófono y dilo de corrido, también desde la pantalla de bloqueo con el widget Dictar. «Cada día a las 10» la convierte en rutina.

NOTAS, JUNTO A TUS TAREAS
Títulos, listas, casillas que se marcan con el dedo, carpetas y un buscador que mira dentro. Una línea pasa a tus tareas de un toque, con su día y su hora, y cualquier tarea puede llevar su nota. Lo que eliminas se guarda 30 días.

CADA COSA A SU HORA
Tus tareas, tus rutinas y tu calendario de Google, iCloud u Outlook en un mismo horario, con el tiempo libre entre medias. Mantén pulsada una tarea y suéltala a la hora que quieras: ahí mismo eliges cuánto dura. Lo que coincide se ve en paralelo, y tus eventos se mueven y se tachan desde la Agenda. Si quieres, tus tareas con hora pasan al calendario que elijas. Tira de la semana hacia abajo y se abre el mes entero.

TE AVISA DONDE TOCA
Al llegar, al salir o al alejarte: «comprar pan al pasar por Mercadona», «llamar a Carlota al salir de casa», «llamar a Miguel al moverme». Guarda tus sitios buscándolos en Mapas, con tu ubicación actual o señalándolos en el mapa, y llámalos como quieras —«casa», «el piso»—. El iPhone te avisa aunque la app esté cerrada.

LA COMPRA, APARTE
La cesta es tu lista de la compra: «pan, leche y 2 kg de arroz» son tres filas. Táchalas en la tienda, repite lo de siempre de un toque y que te avise al llegar al súper.

PARA ESTA SEMANA, NO PARA UN DÍA
«Llamar al banco esta semana», «entregar el informe hasta el viernes»: la tarea sale cada día hasta que la haces y no se queda atrasada antes de tiempo.

HÁBITOS DE UN TOQUE
Lo que se repite —«tomar creatina cada día», «gimnasio los lunes y jueves»— va aparte, con su emoji y su racha. Cada día amanecen sin tachar, a la hora que tú elijas, y se tachan de un toque, también desde la pantalla de bloqueo. ¿Se te olvidó algún día? Márcalo en su historial.

SIN ABRIR LA APP
Widgets de Hoy, de la Bandeja, de tus notas, de tus rutinas y del micrófono. «Oye Siri, apunta en Tasks» y dilo de corrido, incluso con el iPhone bloqueado.

TÁCHALA DESDE EL AVISO
Dile cuánto dura —«gimnasio a las 7 durante una hora»— y al terminar te pregunta si has acabado. Un toque en «Sí, hecha» y listo. Marca o pospón cualquier aviso desde la propia notificación.

TODO, ANTES DE AÑADIR
Toca Detalles y decide en una sola ficha el día, la hora, cuánto dura, los avisos, la sección, si se repite y lo importante que es.

LO IMPORTANTE, MÁS GRANDE
Sin etiquetas ni colores: lo importante se ve más grande. Lo que quedó sin hacer ayer pasa a hoy de un toque, desde la app, el widget o Siri.

DE DÍA Y DE NOCHE
Papel marfil de día y azul de medianoche de noche, o que siga a tu iPhone. En español y en inglés.

EN TU ORDENADOR Y CON LOS TUYOS
Abre Tasks en el ordenador, escanea su código con la cámara del iPhone y verás lo mismo en los dos, al momento. Y comparte una cesta con tu piso o tu familia: lo que alguien añade o tacha os llega a todos. Cifrado de punta a punta: ni nosotros podemos leerlo.

TU OPINIÓN CUENTA
Desde Ajustes, rodea con el dedo cualquier parte de la app y cuéntanos qué cambiarías.

PRIVADA
Sin registro, sin publicidad, sin rastreo. Tus tareas, tus notas, tus lugares y tu ubicación se quedan en tu iPhone; si vinculas otro dispositivo o compartes una cesta, viajan cifrados y el servidor no puede leerlos. Las estadísticas anónimas, solo si las aceptas, y nunca con lo que escribes.
```

**Texto promocional** (170 caracteres; se cambia sin versión nueva)

```
Nuevo: Notas. Títulos, listas, casillas y carpetas al lado de tus tareas, y una línea pasa a tarea de un toque. También en tu ordenador, cifradas.
```

### 3.1 Ficha en inglés (desde la 1.4)

La app habla inglés desde la 1.4, así que la ficha puede tenerlo también: quien tenga el iPhone en
inglés (o la tienda de un país de habla inglesa) la verá así.

**Cómo añadirla (tú, en App Store Connect):**

1. La app → pestaña **Distribución** → en la versión 1.4, arriba a la derecha, el desplegable del idioma
   (pone *Español (España)*) → **Añadir idioma** → **English (U.S.)**.
2. En *English (U.S.)* rellena los campos de la tabla de abajo, la descripción, las palabras clave y las
   novedades (§9.6), y sube las capturas de `docs/capturas/en/` (si no, Apple usaría las españolas).
3. **Información de la app** (columna izquierda) → idioma **English (U.S.)** → **Nombre** y
   **Subtítulo** de la tabla, y las URL de privacidad. **Guardar**.

| Campo | Valor |
|---|---|
| Name | Tasks: to-dos & places |
| Subtitle | Reminders by time and place |
| Support URL | https://diegomolinacatala.github.io/tasks/support.html |
| Privacy Policy URL | https://diegomolinacatala.github.io/tasks/privacy.html |

**Keywords** (99 caracteres; desde la 2.0, «notes» y «memo» en lugar de «location»; desde la 1.8, «grocery» en
lugar de «voice» y «day»):

```
reminders,to-do,todo,list,grocery,notes,memo,routines,habits,dictation,siri,planner,widget,calendar
```

**Description**

```
Jot down your tasks the way you’d say them, with nothing to set up, and keep your notes right next to them. No accounts: everything stays on your iPhone, except what you choose to share, end-to-end encrypted.

Type “dinner with Carlota on Friday at 9pm” and Tasks sets the day, the time and the reminder. Type “buy bread when I get to the supermarket” and it reminds you as you arrive.

TYPE OR DICTATE, THE WAY YOU TALK
One sentence is enough: the day, the time, how long it lasts and the reminders fill themselves in. Tap the microphone and say it in one go, even from the Lock Screen with the Dictate widget. “Every day at 10” turns it into a routine.

NOTES, NEXT TO YOUR TASKS
Titles, lists, checkboxes you tick with your finger, folders and a search that looks inside. Any line becomes a task with one tap, with its day and time, and any task can have its own note. What you delete is kept for 30 days.

EVERYTHING AT ITS TIME
Your tasks, your routines and your Google, iCloud or Outlook calendar in one schedule, with your free time in between. Hold a task and drop it at the time you want: pick how long it takes right there. Things at the same time show side by side, and your events can be moved and checked off from the Agenda. If you like, your timed tasks go to the calendar you choose. Pull the week down to open the whole month.

REMINDS YOU RIGHT THERE
Arriving, leaving or moving away: “buy bread when I get to the supermarket”, “call Carlota when I leave home”, “call Miguel when I move”. Save your places by searching Maps, with your current location or by pinning them on the map, and call them whatever you like —“home”, “my flat”. Your iPhone reminds you even with the app closed.

GROCERIES, ON THE SIDE
The basket is your shopping list: “bread, milk and 2 kg of rice” becomes three rows. Check them off at the store, add the usual with one tap and get a reminder when you arrive.

THIS WEEK, NOT ONE DAY
“Call the bank this week”, “hand in the report by Friday”: the task shows up every day until you do it and never turns overdue too soon.

HABITS, ONE TAP AWAY
What repeats —“take creatine every day”, “gym on Mondays and Thursdays”— goes apart, with its emoji and its streak. Every day they start unchecked, at the time you choose, and you check them off with one tap, even from the Lock Screen. Forgot a day? Mark it in its history.

NO NEED TO OPEN IT
Today, Inbox, Notes, Routines and microphone widgets. “Hey Siri, add to Tasks” and say it in one go, even with your iPhone locked.

CHECK IT OFF FROM THE ALERT
Tell it how long it lasts —“gym at 7 for an hour”— and when it ends it asks if you’re done. One tap on “Yes, done” and that’s it. Mark or snooze any reminder right from the notification.

EVERYTHING, BEFORE ADDING
Tap Details and decide the day, time, duration, reminders, section, repeat and importance in a single sheet.

WHAT MATTERS, BIGGER
No labels, no colors: important things just look bigger. Whatever was left undone yesterday moves to today with one tap, from the app, the widget or Siri.

DAY AND NIGHT
Ivory paper by day and midnight blue by night, or let it follow your iPhone. In English and Spanish.

ON YOUR COMPUTER AND WITH YOUR PEOPLE
Open Tasks on your computer, scan its code with your iPhone camera and see the same on both, instantly. And share a basket with your flatmates or your family: whatever someone adds or checks off reaches everyone. End-to-end encrypted: not even we can read it.

YOUR SAY
From Settings, circle any part of the app and tell us what you’d change.

PRIVATE
No sign-up, no ads, no tracking. Your tasks, notes, places and location stay on your iPhone; if you link another device or share a basket, they travel encrypted and the server can’t read them. Anonymous statistics only if you agree, and never with what you write.
```

**Promotional Text** (opcional)

```
New: Notes. Titles, lists, checkboxes and folders next to your tasks, and any line becomes a task with one tap. On your computer too, encrypted.
```

**Capturas** (desde la 2.0): Apple exige al menos las de iPhone de 6,9" (1320 × 2868 px). Hay dos juegos de
nueve, a ese tamaño exacto y numerados en el orden en que se suben: en español en
[`docs/capturas/`](capturas/) y en inglés en [`docs/capturas/en/`](capturas/en/). Plantilla editorial: doble
filete de oro, el número en romanos como marca de agua, titular a la izquierda y el iPhone girado, asomando por
abajo, con un detalle que sale del marco. Las tres primeras son las que salen en la búsqueda: lo que hace la app
distinta y lo nuevo (desde la 2.0, las notas; desde la 1.9, el ordenador).

1. `01-escribir`: «Escríbelo como lo dices.» La frase con Carlota en la barra y la tarea que sale de
   ella, flotando, con su día y su aviso; y «o díctalo».
2. `02-notas`: «Para todo lo demás.» (desde la 2.0) La nota «Viaje a Lisboa con Carlota» abierta y, flotando, la
   barra de escribir con el botón que pasa la línea a las tareas marcado y la tarea que sale, con su día.
3. `03-ordenador`: «También en tu ordenador.» (desde la 1.9) La app de escritorio en un portátil, con la
   dirección de la web, sus tres columnas (Bandeja, Agenda y la cesta del piso), el iPhone delante con el mismo
   día y «Vinculado con tu iPhone».
4. `04-compartidas`: «La compra, a medias.» (desde la 1.9, en lugar de `04-cesta`) La cesta abierta en la
   pestaña Piso (Mía, Piso, Familia, + Compartida) y, flotando, la tarjeta de invitar: Tú, Ibán y Sarita, el QR y
   «Mandar el enlace».
5. `05-horario`: «Cada cosa a su hora.» El horario con tareas, rutinas y eventos (el café con Aitana en
   paralelo con la comida) y la tarjeta de soltar «Llamar a Ibán» con la cinta de horas.
6. `06-lugares`: «Te avisa donde toca.» El mapa de Lugares y tres avisos apilados: al salir de casa, al llegar
   al súper (con la cesta) y al alejarse.
7. `07-rutinas`: «Hábitos de un toque.» Las rutinas con su racha y la pantalla de bloqueo.
8. `08-sin-abrir`: «A mano, siempre.» Widgets de Hoy, Dictar y Rutinas, Siri y el «¿Has acabado?».
9. `09-tuyas`: «Tuyas. Solo tuyas.» La app en modo oscuro: sin cuentas, sin anuncios y lo que compartes, cifrado.

(Hasta la 1.7 eran diez: los plazos, la ficha del compositor y la importancia siguen en la descripción.)

Los titulares son cortos para que se lean en la miniatura de la búsqueda; los textos de las dos
versiones están en `scripts/store-copy.mjs`. Los emojis son los de Windows (se generan en el portátil):
en el iPhone salen los de Apple.

Cada una es la app real con datos de ejemplo dentro de un iPhone, con titular y un detalle que sale
del marco. Se regeneran cuando cambie la interfaz con `node scripts/app-store-shots.mjs` y
`node scripts/app-store-shots.mjs --en` (compila la web con `--mode shots`, que enseña la pestaña
Lugares con el plano dibujado, y fija el reloj de la página a las 11:20; usa Edge sin ventana; las
plantillas están en `scripts/store-frames.mjs` y `scripts/store-widgets.mjs`, y los datos de ejemplo,
en los dos idiomas, en `scripts/sample-state.mjs`). La letra es Inter y Source Serif 4, lo más parecido
a San Francisco y New York que se puede usar fuera de Apple.

## 4. Privacidad en App Store Connect

*App Privacy* → **Data collection**: *Yes, we collect data* → **Identifiers → Device ID** y, desde la
1.4, **User Content → Customer Support** (*Contenido del usuario → Atención al cliente*). Los dos igual:

- Uso: *App Functionality*
- Vinculado a la identidad: **No**
- Rastreo: **No**

Motivo: el Worker guarda un identificador aleatorio por dispositivo para limitar el dictado, y las
sugerencias que alguien decide enviar desde Ajustes (mensaje, captura opcional y datos técnicos) hasta
que se leen. El audio se procesa al momento y no se conserva, así que según la definición de Apple no se
recopila. La ubicación, las tareas y los lugares nunca salen del iPhone (salvo lo que se ve en la captura
de una sugerencia, si se deja). Debe coincidir con `ios/App/App/PrivacyInfo.xcprivacy`.

**Cómo añadir *Atención al cliente*** (tú, una vez, antes de enviar la 1.4): App Store Connect → la app
→ columna izquierda, **Privacidad de la app** → **Editar** junto a los tipos de datos → marca **Atención
al cliente** (en *Contenido del usuario*) → **Guardar** → en su tarjeta, **Configurar**: *Funcionalidad de
la app* → ¿vinculado a la identidad? **No** → ¿para rastrear? **No** → **Guardar** → arriba a la derecha,
**Publicar**.

**Estadísticas anónimas** (desde la 1.8; tú, una vez, antes de enviarla): App Store
Connect → la app → **Privacidad de la app** → **Editar** junto a los tipos de datos → marca **Interacción con el
producto** (en *Datos de uso*), **Datos de rendimiento** y **Otros datos de diagnóstico** (en *Diagnóstico*) →
**Guardar** → en cada tarjeta, **Configurar**: *Analítica* → ¿vinculado a la identidad? **No** → ¿para rastrear?
**No** → **Guardar** → arriba a la derecha, **Publicar**. Coincide con `PrivacyInfo.xcprivacy`. No hace falta
el permiso de rastreo de Apple (ATT): no hay identificadores ni se cruza nada con otras empresas. La política
(`public/privacidad.html#estadisticas`) tiene que estar publicada (en `main`) antes de enviar la versión.
Nada se manda sin que la persona lo elija: Apple pide permiso incluso para datos de uso anónimos (norma
5.1.1(ii)). Se pregunta en la última lámina de la bienvenida («Tú decides», con tres respuestas del mismo peso
y sin «Saltar») y, a quien la saltó antes de llegar, en una ficha a partir del segundo día (cerrarla es «No»). Las notas para
la revisión (§5) lo dicen. No enviar la TestFlight 54: contaba las visitas sin preguntar.

**Vincular dispositivos y cestas compartidas** (desde la versión que lo lleve; tú, una vez, antes de enviarla):
lo sincronizado pasa por el Worker **cifrado de extremo a extremo** (`docs/sincronizacion.md`): el servidor no
tiene la clave y no puede leer nada. Por prudencia se declara igualmente: **Privacidad de la app** → **Editar** →
marca **Otro contenido del usuario** (en *Contenido del usuario*) → **Configurar**: *Funcionalidad de la app* →
¿vinculado a la identidad? **No** → ¿para rastrear? **No** → **Guardar** → **Publicar**. Y en
`PrivacyInfo.xcprivacy`, el mismo tipo (`NSPrivacyCollectedDataTypeOtherUserContent`, funcionalidad, sin vínculo
ni rastreo). La política (`public/privacidad.html#vincular`) tiene que estar publicada en `main` antes.

Las **notas** (desde la 2.0) no cambian nada aquí: se quedan en el iPhone y, vinculado, viajan cifradas dentro del
mismo tipo, *Otro contenido del usuario*.

**Cifrado**: `ITSAppUsesNonExemptEncryption = false` en `Info.plist` (solo HTTPS y cifrado estándar del
sistema), así que TestFlight no pregunta por la exportación. El cifrado de la sincronización es AES-GCM y ECDH
estándar a través de WebCrypto del propio iOS (WebKit), sin algoritmos propios: sigue siendo exento.

## 5. Notas para la revisión de Apple

En inglés: quien revisa no tiene por qué saber español. Van en **Información para la revisión →
Notas** (máximo 4000 caracteres; estas son 3996 desde la 2.0, que añadió las notas; desde la 1.9, vincular y las cestas compartidas; desde la 1.8, que añadió la cesta, "al moverme", el widget
Dictar y las estadísticas con permiso, y quitó detalles que la app ya enseña; van justas: para añadir algo hay que quitar
otra cosa). Son lo mismo que pidió Apple en el rechazo del
22/09/2026 (§7), sin el vídeo, con el aviso del dictado como quedó tras el rechazo del 23/09/2026 (§8).

```
No account or login. Tasks, notes and places stay on the device. Interface in the device language, Spanish or English (also Ajustes → Idioma). "Bandeja" = Inbox, "Notas" = Notes, "Lugares" = Places, "Ajustes" = Settings.

PURPOSE AND AUDIENCE
A daily to-do list with notes and no sign-up: write or say a task as you would say it and the app sets the day, time and reminder (by time or place).

HOW TO TEST
- First launch shows a short welcome ("Empezar", "Continuar", "Saltar" = Skip); its last card asks about anonymous statistics. The app starts empty.
- Add: tap the bar at the bottom, type "llamar a Ana mañana a las 5" (call Ana tomorrow at 5) and press Return. A chip shows the detected day and time and a reminder is scheduled (notification permission is asked the first time).
- Notas → pencil button: a new note, with titles, lists and checkboxes; the button after the indent ones adds the current line to the tasks. Deleted notes stay 30 days in "Eliminadas".
- Swipe a task right to complete it, left to delete it (Undo appears). Touch and hold it to move it, also onto a day or the schedule.
- Routines: "tomar creatina todos los días a las 10" (take creatine every day at 10) appears in Bandeja → Rutinas; tick it today and it resets tomorrow.
- "gimnasio hoy a las 18:00 durante una hora" (gym today at 6 pm for one hour): when it ends, a notification asks "¿Has acabado?" (Are you done?) with "Sí, hecha" / "Todavía no".
- Location: Lugares → search a place (Apple Maps), use the current location ("while using" only) or tap the map. Then a task → Avisos → Añadir → "Al llegar" or "Al salir" (arriving/leaving) → the place, or type "llamar a Ana al salir de casa" or "llamar a Ana al moverme" (100 m from the current spot). iOS delivers it on arrival or departure (UNLocationNotificationTrigger), even with the app closed. The basket icon (top right) is a shopping list that can alert at a place.
- Dictation: with the bar empty, tap the microphone. The first time, a notice explains that the audio goes to our server and Cloudflare Workers AI; its only button, "Continuar", leads to the iOS microphone permission.
- Siri (Spanish): "Apunta en Tasks", then the task: added without opening the app. Also in Shortcuts.
- Calendar: Ajustes → Calendario → "Ver mi calendario en la Agenda" (full Calendar access); events show in the Agenda. All on device.
- Linked devices (optional): open https://diegomolinacatala.github.io/tasks/ on a computer → "Vincular con el iPhone" shows a QR code; scan it with the iPhone Camera → "Abrir en Tasks" → "Vincular"; both show the same digits. Shared baskets: basket icon → "+ Compartida" → name → QR or link to invite.

EXTERNAL SERVICES
- Sync (only if the user links a device or shares a basket): our backend relays end-to-end encrypted records (AES-GCM, key only on the user's devices, passed in the QR code or link); it cannot read them. Deleted after a year unused.
- Our own backend on Cloudflare Workers, for dictation: it receives the audio (from Siri, only the text) and the local date and time; Whisper transcribes it and NVIDIA Nemotron interprets it, both on Cloudflare Workers AI. Nothing is stored or used for training. Sent only after that notice and microphone access (off in Ajustes → Dictado); otherwise Siri input is parsed on the device. The backend keeps only a random device ID and a token hash, for rate limiting.
- Suggestions (Ajustes → Sugerir una mejora): sent only when the user taps Send.
- Anonymous statistics, opt-in: nothing is counted or sent until the user chooses at the end of the welcome or in a one-time sheet (three equal options), changeable in Ajustes → Estadísticas. Only counters (screens, features, a coarse tap grid), no identifiers or content.
- Apple Maps, EventKit, local notifications, region monitoring; iTunes Search API, to offer updates.
- No ads, tracking, third-party SDKs, payments or authentication.

REGIONAL DIFFERENCES: none.

REGULATED INDUSTRY OR THIRD-PARTY MATERIAL: not applicable.
```

Si la revisión alega la norma 4.2 (funcionalidad mínima de una web empaquetada), responde señalando
lo que solo hace la app: avisos por lugar gestionados por iOS, notificaciones locales con acciones,
Siri y App Shortcuts, accesos rápidos del icono, búsqueda en Apple Maps y vibración háptica.

## 6. Publicar en la App Store

### Antes de empezar

- Probada en el iPhone (§2).
- Rama `capacitor` unida con `main`: despliega el Worker (dictado) y publica la URL de privacidad.
  Después sale una compilación nueva: es la que se envía. Hecho el 21/09/2026: la más reciente
  desde `main` es la 18.
- Capturas: las de `docs/capturas/` (§3), en ese orden.

### En App Store Connect → la app → pestaña **Distribución**

1. **Información de la app** (columna izquierda): subtítulo, categoría *Productividad*,
   **Clasificación por edades → Configurar** (todo *Ninguno/No* → 4+), *Derechos de contenido*:
   no usa contenido de terceros → **Guardar** arriba a la derecha (la primera vez la categoría no se
   guardó y *Añadir a revisión* lo reclamó). El estado de comerciante (UE) no está aquí: es de la
   cuenta, en **Negocio → Acuerdos → Cumplimiento → Digital Services Act**.
2. **Privacidad de la app**: URL de la política → **Guardar**; *Recopilación de datos* →
   **Empezar** → *Sí* → solo **Identificadores → ID de dispositivo** → uso *Funcionalidad de la
   app*, vinculado *No*, rastreo *No* → **Guardar** → **Publicar** (arriba a la derecha).
3. **Precios y disponibilidad**: precio 0 (gratis), países → **Guardar**.
4. **1.0 Preparar para el envío** (bajo *iOS App*):
   - Capturas de pantalla, descripción, palabras clave y URL de soporte (§3; GitHub Issues no vale: §8). La página enseña el
     hueco de 6,5", que no acepta las de 6,9": se suben con **Ver todos los tamaños en "Gestor de
     recursos multimedia"** → *6,9"*, y el de 6,5" queda *Usando Pantalla de 6,9"*.
   - **Compilación → Añadir compilación** → la más reciente.
   - Copyright: `2026 Diego Molina Catalá`.
   - **Información para la revisión**: desmarcar *Se requiere iniciar sesión*; nombre, teléfono y
     correo de contacto; notas del §5.
   - **Publicación de la versión**: *manualmente*.
   - **Guardar** → **Añadir para revisión** → **Enviar a App Review**.
5. Revisión en 24–48 h: *Esperando revisión* → *En revisión* → *Pendiente de publicación del
   desarrollador* → **Publicar esta versión**. Si la rechazan, el motivo llega al *Centro de
   resoluciones*: se corrige, se sube otra compilación y se reenvía.

Versiones posteriores: §9.

## 7. Rechazo del 22/09/2026: 2.1 *Information Needed*

Apple rechazó la 1.0 (compilación 18) con *Guideline 2.1 – Information Needed*: es lo que pide a toda
cuenta nueva sin historial. No señaló ningún fallo; quiere un **vídeo grabado en un iPhone** con la
última versión de iOS y las respuestas a seis preguntas, en una respuesta en App Store Connect y
también en las **Notas** de la revisión (§5).

Como el punto 4 pide nombrar los servicios de IA, antes de responder se añadió el permiso explícito
que exige la norma 5.1.2(i) para compartir datos con una IA de terceros: la primera vez que se toca el
micrófono, un panel explica adónde va el audio y pide **Permitir**; sin permiso no sale nada del
iPhone (Siri usa el analizador local). Se retira en Ajustes → *Dictado*. La política de privacidad
lo cuenta. Va en la compilación siguiente a la 18, que es la que se envía y la que sale en el vídeo.

### 7.1 Grabar el vídeo (tú, en el iPhone)

**Antes**

1. *Ajustes → General → Actualización de software*: si hay una versión de iOS nueva, instalarla
   (Apple pide la última).
2. *TestFlight* → Tasks → **Actualizar** a la compilación nueva.
3. Recomendado, para que el vídeo enseñe los permisos y no tus tareas: en Tasks, **···** →
   *Exportar copia* → *Guardar en Archivos*. Borrar la app (mantener pulsado el icono → *Eliminar
   app*) e instalarla otra vez desde TestFlight. Después de grabar: **···** → *Importar copia*.
4. Si el Centro de control no tiene el botón de grabar: deslizar desde la esquina superior derecha →
   **+** arriba a la izquierda → **Añadir un control** → buscar **Grabación de pantalla**.
5. Mirar la hora y pensar una **dos o tres minutos por delante** (en el guion, `HH:MM`).

**Guion** (unos 3 minutos; el micrófono de la grabación puede ir apagado)

1. En la pantalla de inicio: Centro de control → **Grabar pantalla** → cuenta atrás → cerrar el
   Centro de control.
2. Tocar el icono de **Tasks** (el vídeo tiene que empezar abriendo la app).
3. En *Añadir tarea*: `Llamar a Ana hoy a las HH:MM` → sale la píldora con la hora → **Intro**.
   Aparece el permiso de notificaciones → **Permitir**.
4. Escribir `Comprar pan` → tocar la píldora **Hoy**.
5. Deslizar *Comprar pan* a la derecha (hecha). Escribir `Prueba`, **Intro**, deslizarla a la
   izquierda (borrada) → **Deshacer**.
6. Tocar *Llamar a Ana*: enseñar el panel (hora, duración, recordatorios, importancia) y cerrarlo
   deslizando hacia abajo.
7. **Aa** arriba → arrastrar hacia arriba el número de una tarea (se agranda) → **Aa** otra vez.
8. **Semana** abajo → enseñar la semana → **Tareas**.
9. **···** → *Lugares* → *Añadir lugar* → en *Buscar en Mapas*, un sitio cercano (p. ej.
   `Mercadona`) → permiso de ubicación → **Permitir al usar la app** → tocar un resultado → cerrar el
   panel deslizándolo hacia abajo (se guarda solo) → cerrar Ajustes.
10. Escribir `Comprar leche al pasar por Mercadona` (el nombre del lugar guardado) → píldora *Al
    llegar a…* → **Intro**.
11. Con la barra vacía, **micrófono** → panel *Dictado* → **Permitir** → permiso del micrófono →
    **Permitir** → decir *«cena hoy a las nueve y recuérdamelo media hora antes»* → sale la tarea.
12. Ir a la pantalla de inicio y esperar al aviso de *Llamar a Ana* a las `HH:MM` → mantenerlo
    pulsado → **Hecha** → se abre Tasks con la tarea tachada.
13. Opcional: *«Oye Siri, apunta en Tasks»* → *«comprar fruta mañana»* → Siri responde *Apuntada*.
14. Parar: tocar el indicador rojo arriba a la izquierda → **Detener**. El vídeo queda en *Fotos*.

**Pasarlo al portátil**: cable USB → en el iPhone, **Confiar** → Explorador de archivos → *Apple
iPhone* → *Internal Storage* → *DCIM* → la carpeta más reciente → el `.MOV` más nuevo. Si no se deja,
subirlo a Google Drive desde la app de Drive y bajarlo en el portátil.

### 7.2 Responder y reenviar (tú, en App Store Connect)

1. **Distribución** → *1.0 Rechazado* → en *Información para la revisión*, **Notas**: borrar lo que
   haya y pegar el bloque del §5. Si hay **Archivo adjunto**, subir ahí también el vídeo.
2. En **Compilación**: quitar la 18 (icono **−** o papelera junto a ella) → **Añadir compilación** →
   la nueva → **Listo**. Si pregunta por el cifrado: *Ninguno de los algoritmos mencionados*.
3. **Guardar** (arriba a la derecha).
4. Columna izquierda → **Revisión de apps** → el envío *21 sep, 23:29* → abajo, **Responder al
   equipo de revisión de apps** → pegar la respuesta del §7.3 cambiando `[MODELO]`, `[VERSIÓN]` y
   `[N]` por los tuyos → adjuntar el `.MOV` (si no deja por tamaño: subirlo a Google Drive,
   *Compartir → Cualquier persona con el enlace*, y poner el enlace en lugar de *Attached*) →
   **Enviar**.
5. Arriba a la derecha, **Volver a enviar a revisión de apps**.

### 7.3 Respuesta para Apple

```
Hello, and thank you for reviewing Tasks.

Below is the information you requested. It has also been added to the Notes field of App Review Information.

1. SCREEN RECORDING
Attached. It was recorded on an [MODELO] running iOS [VERSIÓN] with build 1.0 ([N]), the build now selected for review. It starts by launching the app from the Home Screen and shows the typical flow: adding tasks by typing in natural language (with the notification permission prompt), completing and deleting with swipes, the task details, importance mode, the week view, saving a place and adding a location reminder (with the location permission prompt), dictation (with our consent sheet and the microphone permission prompt), and a reminder notification with its actions.
The app has no account registration, login or account deletion (there are no accounts), no user-generated content shared with other people, and no paid content or in-app purchases.

2. PURPOSE AND TARGET AUDIENCE
Tasks is a simple daily to-do list for Spanish-speaking iPhone users who want to jot tasks down quickly and be reminded at the right time or place, without signing up or setting anything up. It removes the friction of typical to-do apps: you write or say a task the way you would say it, for example "llamar a Ana mañana a las 5" (call Ana tomorrow at 5), and the app sets the day, the time and the reminder. Tasks and places are stored only on the device.

3. HOW TO ACCESS THE MAIN FEATURES
No login, credentials or sample files are needed. The interface is in Spanish; labels used below: "Hoy" = Today, "Atrasadas" = Overdue, "Sin fecha" = No date, "Semana" = Week, "Ajustes" (··· button, top right) = Settings, "Lugares" = Places, "Recordatorios" = Reminders, "Permitir" = Allow.
- Add: in the bar at the bottom type "llamar a Ana mañana a las 5" and press Return. A chip shows the detected day and time and a reminder is scheduled; notification permission is requested the first time a reminder exists.
- Swipe a task right to complete it, left to delete it (Undo appears). Drag the handle on the right to reorder, or onto a day of the week strip to move it. Swipe the week strip to change week.
- Tap a task to edit date, time, duration, reminders and importance. The "A" button (top right) is importance mode: drag the number on a task; more important tasks get a larger title.
- Routines: type "tomar creatina todos los días a las 10" (take creatine every day at 10). It appears in Bandeja → Rutinas; tick it for today and it resets the next day. The "Rutinas" Lock Screen widget ticks it with one tap.
- Duration: "gimnasio hoy a las 18:00 durante una hora" (gym today at 6 pm for one hour). When it ends, a notification asks "¿Has acabado?" (Are you done?) with "Sí, hecha" / "Todavía no".
- Location reminders: Lugares → "Buscar o añadir un lugar" → search a place (Apple Maps) or "Usar mi ubicación actual". Location is requested "while using" only. Then open a task → Recordatorios → Añadir → the place. iOS delivers the notification on arrival or departure (UNLocationNotificationTrigger), even with the app closed.
- Dictation: with the bar empty, tap the microphone. The first time, a sheet explains that the audio is sent to our server and processed by Cloudflare Workers AI, and asks for permission ("Permitir"); then iOS asks for the microphone. Example: "cena hoy a las nueve y recuérdamelo media hora antes" (dinner today at 9, remind me half an hour before).
- Siri (Spanish): "Apunta en Tasks", then the task. It is added in the background without opening the app. The same actions are in the Shortcuts app ("Añadir tarea", "Pasar atrasadas a hoy"). Also: "Hoy" widget and Home Screen quick actions (long-press the icon).
- Ajustes: light or dark appearance; export or import a JSON backup.

4. EXTERNAL SERVICES
- Our own backend on Cloudflare Workers, used for dictation. It receives the audio (from Siri, only the text) plus the device's local date and time; the audio is transcribed with OpenAI Whisper and the text is interpreted with NVIDIA Nemotron, both running on Cloudflare Workers AI. Nothing is stored or logged, and Cloudflare does not use this data to train models. This happens only after the user explicitly allows it in the app, and the permission can be withdrawn in Ajustes → Dictado. Without it nothing is sent and Siri input is parsed on the device.
- The backend keeps only a random device ID and a hash of its access token, for rate limiting.
- Apple Maps (MapKit local search) to find places; iOS local notifications and region monitoring for reminders.
- No analytics, advertising, tracking, third-party SDKs, payment or authentication services.

5. REGIONAL DIFFERENCES
None. The app works the same in every region where it is available. Its interface and language parsing are in Spanish.

6. REGULATED INDUSTRY OR PROTECTED THIRD-PARTY MATERIAL
Not applicable: the app does not operate in a regulated industry and does not include third-party protected material.

Thank you,
Diego Molina Catalá
```

## 8. Rechazo del 23/09/2026: 5.1.1(iv) y 1.5

Apple revisó la compilación 20 (en un iPad Air, con la app de iPhone ampliada) y señaló dos cosas:

- **5.1.1(iv), permiso del micrófono.** El panel del dictado salía antes de la petición del micrófono
  con **Permitir** y **Ahora no**. Apple no admite que un aviso previo pida permiso por su cuenta ni que
  deje aplazar la petición del sistema: pide un botón tipo *Continuar* y que siempre lleve a ella.
  Ahora el panel tiene solo **Continuar**, no se cierra de otra forma (ni tocando fuera ni deslizando)
  y lleva directo al permiso de iOS, que es quien decide. El permiso del dictado queda dado cuando iOS
  concede el micrófono; si lo deniega, no se envía nada, el panel vuelve la próxima vez y un aviso
  *Sin acceso al micrófono* lleva a **Ajustes** (lo que sugiere Apple). El texto de iOS
  (`NSMicrophoneUsageDescription`) nombra también la IA de Cloudflare, para cumplir la 5.1.2(i).
- **1.5, URL de soporte.** GitHub Issues no cuenta como web de soporte (pide cuenta y no tiene
  información). Ahora es `https://diegomolinacatala.github.io/tasks/soporte.html`: correo de contacto
  (`diegomolinacatala+tasks@gmail.com`), preguntas frecuentes en español, un resumen en inglés y la
  política de privacidad. La política también da ya ese correo.

### 8.1 Responder y reenviar (tú, en App Store Connect)

1. Esperar a que la compilación nueva (la primera después de la 20) salga en *TestFlight* sin el
   aviso *Procesando*. Llega un correo de Apple cuando está lista.
2. **Distribución** → columna izquierda, **1.0 Rechazado** (bajo *App para iOS*):
   - **URL de soporte**: borrar la de GitHub y pegar `https://diegomolinacatala.github.io/tasks/soporte.html`.
   - **Compilación**: pasar el ratón por la 20 → **−** (o la papelera) → **Añadir compilación** → la
     nueva → **Listo**. Si pregunta por el cifrado: *Ninguno de los algoritmos mencionados*.
   - **Información para la revisión → Notas**: borrar lo que haya y pegar el bloque del §5.
   - **Guardar** (arriba a la derecha).
3. Columna izquierda → **Revisión de apps** → el envío del *martes, 11:14* → abajo del todo, en el
   mensaje de Apple, **Responder** → pegar la respuesta del §8.2 cambiando `[N]` por el número de la
   compilación nueva → **Enviar**.
4. Arriba a la derecha, **Volver a enviar a revisión de apps**.

### 8.2 Respuesta para Apple

```
Hello, and thank you for the detailed feedback.

Both issues are resolved in build 1.0 ([N]), which is now selected for review.

Guideline 5.1.1(iv) - Microphone permission
The notice shown before the microphone permission request no longer has "Permitir" (Allow) or "Ahora no" (Not now). Its only button is "Continuar" (Continue) and it cannot be dismissed in any other way, so the user always proceeds to the iOS microphone permission request, where they decide. The notice only explains where the audio goes (our server and Cloudflare Workers AI), which guideline 5.1.2(i) requires us to disclose; the microphone purpose string says the same. If microphone access is denied, nothing is sent, dictation stays off and the app shows a message with a button that opens the app's page in Settings. Typing tasks works without the microphone.

Guideline 1.5 - Support URL
The Support URL is now https://diegomolinacatala.github.io/tasks/soporte.html, a support page with a contact email address, frequently asked questions (in Spanish, with a summary in English) and a link to the privacy policy.

Thank you,
Diego Molina Catalá
```

## 9. Actualizaciones

La 1.0 está en la App Store desde el 27/09/2026 (compilación 24):
https://apps.apple.com/es/app/tasks-tareas-y-lugares/id6812776586. La app lleva la web dentro
(`dist-native/`), así que un cambio en `src/`, `ios/` o `public/` solo llega a quien la instaló con una
versión nueva y su revisión. Lo demás sigue igual:

- Un push a `main` publica la web al momento y, si toca la app, sube una compilación a TestFlight, que
  solo ves tú.
- El Worker se despliega al momento y atiende también a la versión de la App Store que cada uno tenga
  instalada: sus cambios, siempre compatibles hacia atrás.

### 9.1 Número de versión

`MARKETING_VERSION` (`ios/App/App.xcodeproj/project.pbxproj`, cuatro veces: app y widget, Debug y
Release) es la versión que se publica y tiene que ser mayor que la última aprobada: App Store Connect
rechaza las compilaciones de una versión ya aprobada y el CI falla al subir (`ITMS-90186`,
`ITMS-90062`), también la ejecución programada del día 1. Por eso, **en cuanto Apple apruebe una
versión, se sube** (1.7 → 1.8…) antes del siguiente push que toque la app. Ahora es la 1.8.

### 9.2 Probar la compilación (tú, en el iPhone)

1. Tras el push, *Actions* → **iOS** en verde; entre 5 y 30 minutos después TestFlight enseña
   **1.5 (N)**.
2. *TestFlight* → Tasks → **Actualizar**, y probar.

En el iPhone solo cabe una: la de TestFlight (punto naranja junto al nombre) sustituye a la de la App
Store, y al revés. Las tareas suelen conservarse, pero Apple no lo garantiza: antes de cambiar de una a
otra, **···** → *Exportar copia* → *Guardar en Archivos*.

### 9.3 Enviar a revisión (tú, en App Store Connect)

1. **Distribución** → columna izquierda, **+** junto a *App para iOS* → versión `1.2` (la misma que
   `MARKETING_VERSION`) → **Crear**. La versión nueva copia de la anterior las capturas, la
   descripción, las palabras clave, las URL y la información para la revisión. Si la anterior sigue
   *Pendiente de publicación del desarrollador*, hay que publicarla antes (**Publicar esta versión**):
   mientras tanto el **+** no sale.
2. **Novedades de esta versión** (obligatorio en una actualización): lo nuevo, en pocas líneas. Es
   lo que se lee en la App Store. El texto de la 1.2 está en §9.4 (el de la 1.1 fue *«Diseño nuevo,
   en papel marfil y tinta azul marino, con icono nuevo y una apertura más cuidada. Corregido: al
   elegir una hora a mano podía guardarse otra.»*). Si cambian las capturas, en esa misma página
   **Capturas de pantalla** → borrar las antiguas del tamaño de 6,9" y arrastrar las de
   `docs/capturas/` en orden.
3. **Compilación** → **Añadir compilación** → la **1.2 (N)** probada → **Listo**.
4. Solo si hace falta: si cambia lo que se recoge (§4), **Privacidad de la app** y
   `PrivacyInfo.xcprivacy`; si hay algo nuevo que Apple necesite saber para probarlo, las **Notas** (§5).
5. **Publicación de la versión**: *automáticamente* (sale en cuanto la aprueben; *manualmente* si
   se quiere elegir el día). Si aparece la publicación por fases, desactivada: a todos a la vez.
6. **Guardar** → **Añadir para revisión** → **Enviar a App Review**. Llega un correo en cada cambio
   de estado; una actualización suele revisarse en menos de un día.
7. Aprobada: subir `MARKETING_VERSION` a la siguiente (§9.1). Quien tenga activadas las
   actualizaciones automáticas la recibe sola.

### 9.4 La 1.2 (30/09/2026)

La primera actualización grande: cuatro pestañas, agenda con horario, rutinas, modo oscuro, el mes
desplegable, los emojis, la barra de escribir nueva y la bienvenida. Compilación: la **1.2 (29)**, de
`capacitor` (commit `14fe2f2`); publicada el 30/09/2026. Cambia casi toda la ficha, así que además de
los pasos de §9.3:

- **Capturas**: borrar las que haya en 6,9" y subir las nueve de `docs/capturas/`, de `1-agenda` a
  `9-widget`, en ese orden.
- **Descripción** y **Palabras clave**: las de §3 (la descripción solo se puede cambiar con una
  versión nueva: es ahora o en la siguiente).
- **Notas para la revisión**: las de §5, que ya cuentan la bienvenida, los destinos de la barra y el
  mes. Quien revisa instala de cero y lo primero que ve es la bienvenida.
- **Privacidad**: sin cambios (no se recoge nada nuevo).

**Novedades de esta versión**

```
Tasks se ha rehecho de arriba abajo.

• Agenda: tu día en un horario, con el tiempo libre entre medias. Tira de la semana hacia abajo y se abre el mes entero.
• Rutinas: lo que se repite, con su emoji y su racha. Se tachan de un toque, también desde el widget de la pantalla de bloqueo.
• Barra de escribir nueva: al tocarla eliges adónde va (hoy, mañana o sin fecha) y puedes apuntar varias seguidas.
• Modo oscuro: claro, oscuro o automático.
• Lugares con mapa y radio ajustable.
• Una bienvenida para quien llega de nuevas.
• Deslizar las tareas va más fino.
```

**Texto promocional** (opcional, 170 caracteres; se puede cambiar sin versión nueva)

```
Nuevo: agenda con horario, rutinas con emoji que se tachan desde la pantalla de bloqueo, el mes entero de un tirón y modo oscuro.
```

### 9.5 La 1.3 (01/10/2026, compilación 30)

Aprobada: el 03/10/2026, al subir lo siguiente, App Store Connect respondió que la 1.3 ya no admite
compilaciones (*train version '1.3' is closed*). Comprobar en App Store Connect si está publicada o
*Pendiente de publicación del desarrollador* (entonces, **Publicar esta versión**).

La ficha del compositor y la bienvenida también al actualizar. **Detalles** (o tirar del asa de la barra
de escribir) la despliega en una ficha con todo lo de una tarea antes de añadirla; y la bienvenida, que
en la 1.2 solo salía en una instalación nueva, sale ahora también a quien actualiza (a todos los que
vienen de la 1.2 o antes, entera; después, solo las láminas nuevas). Pasos de §9.3; la ficha de la
tienda no cambia salvo, si se quiere, una captura de la ficha.

**Novedades de esta versión**

```
• Detalles al escribir: toca Detalles (o tira de la barra hacia arriba) y elige el día, la hora, la duración, los avisos, la sección, la importancia o si se repite antes de añadir la tarea.
• Duración en una regla: arrastra para elegir cuánto dura y mantén el dedo al final para alargarla, hasta medio día.
• La bienvenida sale también al actualizar, con lo nuevo de cada versión.
```

### 9.6 La 1.4 (03/10/2026)

Lo nuevo: el **inglés** (Ajustes → Idioma), el **widget de la Bandeja**, una app **más fluida en iPhone
antiguos**, las **sugerencias** (Ajustes → *Sugerir una mejora*: rodear cualquier parte de la app y
escribir qué cambiarías; llegan al buzón, ver CLAUDE.md, "Sugerencias"), la **hora a la que se renuevan
las rutinas** y una lámina nueva en la bienvenida (*Sugerencias*, con la cena con Carlota). Se envía la
compilación **1.4 (35)**. Cambian las capturas, la descripción, la privacidad y las notas: todo está en
este documento, en el orden en que se hace.

**Antes (en el iPhone, 5 minutos)**

1. *TestFlight* → Tasks → **Actualizar** a la 1.4 (35) y abrirla: como ya viste la bienvenida de la 1.3,
   tiene que salir *Hay cosas nuevas* → **Ver lo nuevo** → la lámina *Sugerencias*: rodear una fila con el
   dedo y tocar *Enviar*.

**En App Store Connect** (https://appstoreconnect.apple.com → **Apps** → *Tasks: tareas y lugares*)

2. Si la 1.3 sale como *Pendiente de publicación del desarrollador*: ábrela → **Publicar esta versión**.
   Mientras no esté publicada no se puede crear la siguiente.
3. **Distribución** → columna izquierda, **+** junto a *App para iOS* → escribe `1.4` → **Crear**. La
   versión nueva copia la ficha de la anterior.
4. **Capturas** (ficha en *Español (España)*, arriba a la derecha):
   1. En *Vista previa y capturas de pantalla*, la pestaña **iPhone** → tamaño **6,9"**.
   2. Pasa el ratón por cada captura antigua → **×** (son nueve) hasta dejarlo vacío.
   3. Abre `docs/capturas/` en el Explorador de archivos, selecciona las diez (`01-escribir` …
      `10-privada`) y arrástralas juntas al hueco. Salen en orden por el nombre; si no, se ordenan
      arrastrándolas.
5. **Texto promocional**: el de §3 (empieza por «Nuevo: rodea…»).
6. **Descripción**: la de §3, entera (la anterior se borra). **Palabras clave**: sin cambios.
7. **Novedades de esta versión**: las de abajo.
8. Baja hasta **Compilación** → **Añadir compilación** → **1.4 (35)** → **Listo**. Si pregunta por el
   cifrado: *Ninguno de los algoritmos mencionados*.
9. **Información para la revisión de la app** → **Notas**: borra lo que haya y pega las de §5 (cambiaron:
   ahora dicen que la app también está en inglés y cuentan las sugerencias).
10. **Publicación de la versión**: *Publicar automáticamente esta versión*.
11. Arriba a la derecha, **Guardar**.

**La ficha en inglés** (la primera vez; las siguientes, solo sus novedades)

12. Arriba a la derecha, el desplegable del idioma (pone *Español (España)*) → **Añadir idioma** →
    **English (U.S.)**. Se abre la ficha en inglés de la 1.4, vacía.
13. Rellena con lo de §3.1: **Promotional Text**, **Description**, **Keywords**, **Support URL**
    (`https://diegomolinacatala.github.io/tasks/support.html`) y **What’s New** (abajo).
14. Capturas: igual que en el paso 4, pero arrastrando las diez de `docs/capturas/en/`.
15. **Guardar**.
16. Columna izquierda, **Información de la app** → desplegable del idioma → **English (U.S.)** → **Name**
    `Tasks: to-dos & places`, **Subtitle** `Reminders by time and place`, **Privacy Policy URL**
    `https://diegomolinacatala.github.io/tasks/privacy.html` → **Guardar**.

**La privacidad** (una vez; Apple puede rechazarla sin esto, porque las sugerencias salen del iPhone)

17. Columna izquierda, **Privacidad de la app** → **Editar** junto a los tipos de datos → marca **Atención
    al cliente** (en *Contenido del usuario*) → **Guardar** → en su tarjeta, **Configurar**: *Funcionalidad
    de la app* → ¿vinculado a la identidad? **No** → ¿para rastrear? **No** → **Guardar** → arriba a la
    derecha, **Publicar**.

**Enviar**

18. Vuelve a **Distribución** → *1.4 Preparar para el envío* → arriba a la derecha, **Añadir para
    revisión** → **Enviar a App Review**. Llega un correo con cada cambio de estado; una actualización
    suele revisarse en menos de un día.
19. Cuando la aprueben, dímelo: hay que subir `MARKETING_VERSION` a 1.5 antes de la siguiente
    compilación (§9.1) y, si quieres, unir `capacitor` a `main` para que la web pública lleve lo mismo.

**Novedades de esta versión**

```
• Ahora también en inglés: Ajustes → Idioma.
• Widget nuevo de la Bandeja: lo que aún no tiene fecha, para tacharlo sin abrir la app.
• Sugerencias: en Ajustes, rodea con el dedo cualquier parte de la app y cuéntanos qué cambiarías.
• Las rutinas se renuevan a la hora que elijas: tócala bajo tus rutinas, en la Bandeja.
• Más fluida en iPhone antiguos.
```

**What’s New in This Version** (la ficha en inglés)

```
• Now in English and Spanish: Settings → Language.
• New Inbox widget: check off what doesn’t have a date yet, without opening the app.
• Suggestions: in Settings, circle any part of the app and tell us what you’d change.
• Routines reset at the time you choose: tap it under your routines, in the Inbox.
• Smoother on older iPhones.
```

### 9.7 La 1.5 (05/10/2026)

La 1.4 se aprobó el 05/10/2026. Lo nuevo, casi todo pedido por amigos en el buzón de sugerencias:

- **Plazos**: «esta semana», «hasta el viernes», «del lunes al viernes» (o en una tarea, *Cuándo* →
  *Hasta…*). La tarea sale cada día hasta hacerla y no queda atrasada antes de tiempo.
- **Lugares**: **elegir en el mapa** (Apple Maps a pantalla completa; tocar un comercio da su nombre),
  **otros nombres** («el piso») y lo dictado con otra grafía casa con el lugar guardado.
- **Rutinas**: el **historial se corrige** tocando los días (o pasando el dedo) y el atajo **una vez por
  semana** («Los martes»).
- **Mantener pulsada** una tarea para moverla: ya no hay asa en el borde derecho.
- Lo **tachado otros días** en la Bandeja se pliega.

Se envió la compilación **1.5 (38)** y se aprobó (el 08/10/2026 la subida respondió *train version '1.5'
is closed*). Cambiaron las capturas (una nueva, *Plazos*), la descripción, el texto promocional y las
notas para la revisión. La privacidad no cambió: el mapa es de Apple y no se recoge nada nuevo.

**Antes (en el iPhone, 10 minutos)**

1. *TestFlight* → Tasks → **Actualizar** a la **1.5 (38)** y probar lo de arriba: escribir «llamar al
   banco esta semana»; mantener pulsada una tarea y moverla; un lugar → **Elegir en el mapa** (arrastrar,
   tocar un comercio, *Usar este punto*); una rutina → *Constancia* → tocar un día pasado. Si algo falla,
   dímelo antes de enviar.

**En App Store Connect** (https://appstoreconnect.apple.com → **Apps** → *Tasks: tareas y lugares*)

2. Si la 1.4 sale como *Pendiente de publicación del desarrollador*: ábrela → **Publicar esta versión**.
   Mientras no esté publicada no se puede crear la siguiente.
3. **Distribución** → columna izquierda, **+** junto a *App para iOS* → escribe `1.5` → **Crear**. La
   versión nueva copia la ficha de la 1.4 (en los dos idiomas).
4. **Capturas** (ficha en *Español (España)*, el desplegable de arriba a la derecha):
   1. En *Vista previa y capturas de pantalla*, la pestaña **iPhone** → tamaño **6,9"**.
   2. Pasa el ratón por cada captura antigua → **×** (son diez) hasta dejarlo vacío.
   3. Abre `docs/capturas/` en el Explorador de archivos, selecciona las diez (`01-escribir` …
      `10-privada`) y arrástralas juntas al hueco. Salen en orden por el nombre; si no, se ordenan
      arrastrándolas. La cuarta es la nueva, `04-plazos`.
5. **Texto promocional**: el de §3 (empieza por «Nuevo: tareas para «esta semana»…»).
6. **Descripción**: la de §3, entera (la anterior se borra). **Palabras clave**: sin cambios.
7. **Novedades de esta versión**: las de abajo.
8. Baja hasta **Compilación** → **Añadir compilación** → **1.5 (38)** → **Listo**. Si pregunta por el
   cifrado: *Ninguno de los algoritmos mencionados*.
9. **Información para la revisión de la app** → **Notas**: borra lo que haya y pega las de §5 (cambian:
   mantener pulsado en lugar del asa, los plazos y *Elegir en el mapa*).
10. **Publicación de la versión**: *Publicar automáticamente esta versión*.
11. Arriba a la derecha, **Guardar**.

**La ficha en inglés**

12. Desplegable del idioma (arriba a la derecha) → **English (U.S.)**.
13. **Promotional Text** y **Description**: los de §3.1, enteros. **What’s New**: el de abajo.
14. Capturas: igual que en el paso 4, pero borrando las diez inglesas y arrastrando las de
    `docs/capturas/en/`.
15. **Guardar**.

**Enviar**

16. Vuelve a la ficha en español → arriba a la derecha, **Añadir para revisión** → **Enviar a App
    Review**. Llega un correo con cada cambio de estado; una actualización suele revisarse en menos de
    un día.
17. Cuando la aprueben, dímelo: hay que subir `MARKETING_VERSION` a 1.6 antes de la siguiente
    compilación (§9.1).

**Novedades de esta versión**

```
• Plazos: «esta semana», «hasta el viernes» o «del lunes al viernes». La tarea sale cada día hasta que la haces, sin quedar atrasada. También en Cuándo → Hasta…
• Lugares: elige el punto exacto en el mapa (o toca un comercio) y dales otros nombres, como «el piso», para escribirlos o dictarlos a tu manera.
• Rutinas: corrige su historial tocando los días y repítelas una vez por semana de un toque.
• Para mover una tarea, mantenla pulsada: ya no hay asa en el borde.
• Lo tachado otros días se pliega en la Bandeja.
```

**What’s New in This Version** (la ficha en inglés)

```
• Time frames: “this week”, “by Friday” or “between Monday and Thursday”. The task shows up every day until you do it, never overdue too soon. Also in When → Until…
• Places: pick the exact spot on the map (or tap a shop) and give them other names, like “my flat”, to type or say them your way.
• Routines: fix their history by tapping the days, and repeat them once a week with one tap.
• To move a task, touch and hold it: no more handle on the edge.
• Tasks checked off on earlier days fold away in the Inbox.
```

### 9.8 La 1.6 (10/10/2026)

Lo nuevo:

- **El calendario del iPhone en la Agenda**: los eventos de iCloud, Google u Outlook salen en el horario,
  con el color de su calendario; lo de todo el día, encima; un punto en los días que tienen algo; el
  widget Hoy enseña lo siguiente. En Ajustes → Calendario, el paso a paso para añadir Google u Outlook.
- **Tus tareas con hora, en el calendario que elijas** (Ajustes → Calendario → *Añadir mis tareas*): en
  uno propio, «Tasks», o en uno tuyo, como el del trabajo para que lo vea quien lo comparte. Al tachar
  una tarea, su evento se borra.
- Un **+ en cada sección** para escribir directamente en ella.
- **Aviso de versión nueva**: al abrir la app, si hay una más nueva en la App Store, sale con sus
  novedades y un botón que lleva a actualizarla.

Cambian las **capturas** (la tercera es ahora `03-calendario`), la **descripción** y el **texto
promocional** (§3 y §3.1) y las **notas para la revisión** (§5). La privacidad **no cambia**: el
calendario se lee y se escribe en el propio iPhone (EventKit) y no se sube a ningún servidor; la consulta
de la versión es la búsqueda pública de la App Store y no lleva datos del usuario.

**Novedades de esta versión**

```
• Tu calendario en la Agenda: los eventos de iCloud, Google u Outlook salen en el horario, junto a tus tareas, y lo siguiente en el widget.
• Tus tareas con hora, en el calendario que elijas: uno propio de Tasks o el del trabajo, para que lo vea quien lo comparte. Al tacharlas, se quitan.
• ¿Usas Google u Outlook? En Ajustes → Calendario tienes el paso a paso para añadirlo.
• Un + en cada sección para escribir directamente en ella.
• Cuando haya una versión nueva, te avisamos al abrir la app.
```

**What’s New in This Version** (la ficha en inglés)

```
• Your calendar in the Agenda: iCloud, Google or Outlook events show up in your schedule next to your tasks, and what’s next in the widget.
• Your timed tasks in the calendar you choose: a Tasks one or your work calendar, so whoever shares it sees them. Checked off, they’re removed.
• Use Google or Outlook? Settings → Calendar walks you through adding it.
• A + on each section to add a task right into it.
• When a new version is out, we’ll let you know when you open the app.
```

### 9.9 La 1.7 (15/10/2026, compilación 47)

La 1.6 se aprobó el 13/10/2026. La 1.7 junta la auditoría de experiencia (`docs/auditoria/`), lo que pidió
el usuario al probarla (la regla, la barra y el deslizador como antes; el radio desde 20 m), lo del buzón
(el mapa de Lugares) y, pedido el 14/10/2026 antes de enviarla:

- **Avisos al salir de un sitio**, a la vista: ya existían («al salir de casa»), pero escondidos. Ahora el
  analizador entiende también «cuando me vaya de», «al irme de», «al marcharme de» (y «cuando vuelva a» como
  llegar), el selector de avisos de una tarea pregunta primero *Al llegar / Al salir* y lo de salir lleva su
  icono en filas, barra, ficha, tarjetas de Lugares y el panel del lugar.
- Una **lámina nueva** en la bienvenida, *Lugares* (versión 6, solo en el iPhone): un plano con tu casa y el
  Mercadona; al arrastrar tu punto fuera de casa cae «Al salir de Casa · Llamar a Carlota».
- **Ajustes más sencillo**: una sola pantalla de filas con su valor; el detalle de cada una, en su panel.

Se envía la **1.7 (47)**: la 46 con el mando de los tamaños del modo "Aa" como antes de la auditoría
(se arrastra hacia arriba o abajo otra vez), sin más cambios en la ficha. **Aprobada** el 19/10/2026
(la subida siguiente respondió *train version '1.7' is closed*). Cambian las **capturas** (las veinte; la que más, `02-lugares`, con el aviso al
salir), la **descripción** (el párrafo de los lugares, §3 y §3.1), el **texto promocional** (§3 y §3.1) y las
**notas para la revisión** (§5: los avisos al salir y tocar el mapa). La privacidad **no cambia**.

**Antes (en el iPhone, 5 minutos)**

1. *TestFlight* → Tasks → **Actualizar** a la **1.7 (47)**. Al abrir: *Hay cosas nuevas* → **Ver lo nuevo**
   → la lámina *Lugares*: arrastrar el punto fuera de casa y hasta el Mercadona.
2. Escribir `llamar a Carlota cuando me vaya de casa` (con un lugar «Casa» guardado): la píldora dice *Al
   salir de Casa*. Y el «Hecha» del aviso de una tarea con el iPhone bloqueado (sale en las novedades).

**En App Store Connect** (https://appstoreconnect.apple.com → **Apps** → *Tasks: tareas y lugares*)

3. Si la 1.6 sale como *Pendiente de publicación del desarrollador*: ábrela → **Publicar esta versión**.
4. **+** junto a *App para iOS* → `1.7` → **Crear**.
5. **Capturas** (*Español (España)*): iPhone 6,9" → borrar las diez → arrastrar las diez de `docs/capturas/`.
6. **Texto promocional** y **Descripción**: los de §3, enteros. **Palabras clave**: sin cambios.
7. **Novedades de esta versión**: las de abajo.
8. **Compilación** → **1.7 (47)**. Cifrado: *Ninguno de los algoritmos mencionados*.
9. **Información para la revisión** → **Notas**: las de §5, enteras.
10. **Publicación**: automática. **Guardar**.
11. **English (U.S.)**: **Promotional Text** y **Description** de §3.1, **What’s New** de abajo, y las capturas
    de `docs/capturas/en/`. **Guardar**.
12. **Añadir para revisión** → **Enviar a App Review**. Aprobada: subir `MARKETING_VERSION` a 1.8.

**Novedades de esta versión**

```
• Avisos al salir de un sitio: «llamar a Carlota al salir de casa» y te avisa en cuanto te vas. También en cada tarea, en Avisos → Al salir.
• Lugares: toca el mapa para verlos todos con su radio y añade uno nuevo con una chincheta. El radio ya baja hasta 20 m.
• Ajustes, más sencillo: todo en una pantalla y cada cosa en su panel.
• «Hecha» en el aviso de una tarea la tacha sin abrir la app, también con el iPhone bloqueado.
• Deshacer en todo: borrar un lugar, quitar un aviso, posponer, importar una copia…
• Y decenas de pequeños retoques en toda la app.
```

**What’s New in This Version** (la ficha en inglés)

```
• Reminders when you leave a place: “call Carlota when I leave home” goes off the moment you head out. Also in any task, under Reminders → Leaving.
• Places: tap the map to see them all with their radius, and drop a pin to add a new one. The radius now goes down to 20 m.
• Simpler Settings: everything on one screen, each thing in its own panel.
• “Done” on a task’s notification checks it off without opening the app, even with your iPhone locked.
• Undo everywhere: deleting a place, removing a reminder, snoozing, importing a backup…
• And dozens of small touches all over the app.
```

### 9.10 La 1.8 (19/10/2026)

La 1.7 se aprobó el 19/10/2026. La 1.8 trae lo que pidió el usuario ese día, en una sola petición:

- **El micrófono en un widget**: en la pantalla de inicio y en la de bloqueo, y con iOS 18 un control para
  el centro de control, los botones de abajo de la pantalla de bloqueo y el botón de acción. Un toque abre
  Tasks escuchando (con Face ID por medio si está bloqueado: iOS no deja grabar sin la app delante).
- **Soltar una tarea en el horario**: mantenerla pulsada y soltarla entre dos cosas del horario; ahí mismo
  una tarjeta propone la hora y la duración.
- **Mover los eventos del calendario** desde la Agenda: a otro día (en la tira) o a otra hora (en el
  horario); el cambio llega a Google, Outlook o iCloud como si se hubiera hecho en Calendario.

Y lo del buzón (la compilación **50**, del mismo día):

- **Tachar los eventos del calendario** en la Agenda (tocar su cápsula o deslizarlos a la derecha), solo en
  Tasks: el calendario no cambia.
- **Secciones que se distinguen** de las tareas: en tinta y con un filete de oro.
- Al abrir la barra de escribir, **una frase de ejemplo** que enseña que escribir entiende lo mismo que
  dictar.
- **Soltar en el horario a la altura de la hora**, de 15 en 15 minutos, y **lo que coincide, en paralelo**
  (lo pidió el usuario para esta misma compilación).

Cambian las **novedades** (abajo) y las **notas para la revisión** (§5: añadir que mover un evento lo
escribe EventKit con el permiso de calendario que ya se pide, y que el widget Dictar abre la app con el
micrófono, con el permiso de siempre). Descripción, palabras clave, texto promocional, capturas y
privacidad, sin cambios (la privacidad: nada nuevo sale del iPhone).

**Antes (en el iPhone)**

1. *TestFlight* → Tasks → **Actualizar** a la **1.8 (50)** (la 49 trae lo de abajo; la 50, además, lo del buzón y el horario). Añadir el widget **Dictar** a la pantalla de bloqueo y tocarlo con el iPhone
   bloqueado; en iOS 18, Ajustes → Fondo de pantalla → Personalizar → botón de abajo → **Dictar en Tasks**.
2. En la Agenda: mantener pulsada una tarea de *Sin hora* y soltarla en el horario; **Listo** y
   **Deshacer**. Con el calendario conectado, mover un evento de Google a mañana y comprobarlo en Calendario.
   Con la **50**: tocar la cápsula de un evento (se tacha) y deslizar otro a la derecha; en Calendario, igual.
   Bajar despacio una tarea por el horario (la hora salta de 15 en 15) y soltarla encima de otra (en paralelo).

**En App Store Connect** (https://appstoreconnect.apple.com → **Apps** → *Tasks: tareas y lugares*)

3. Si la 1.7 sale como *Pendiente de publicación del desarrollador*: ábrela → **Publicar esta versión**.
4. **+** junto a *App para iOS* → `1.8` → **Crear**.
5. **Novedades de esta versión**: las de abajo. Capturas, descripción, palabras clave y texto
   promocional: sin cambios.
6. **Compilación** → **1.8 (50)**, la que trae lo del buzón y el horario. Cifrado: *Ninguno de los algoritmos mencionados*.
7. **Información para la revisión** → **Notas**: las de §5 con las dos frases nuevas.
8. **Publicación**: automática. **Guardar**.
9. **English (U.S.)**: **What’s New** de abajo. **Guardar**.
10. **Añadir para revisión** → **Enviar a App Review**. Aprobada: subir `MARKETING_VERSION` a 1.9.

**Novedades de esta versión**

```
• Dicta desde la pantalla de bloqueo: un widget (y en iOS 18 un control, también para el botón de acción) abre Tasks ya escuchando.
• Mantén pulsada una tarea y suéltala en el horario a la altura de la hora que quieras, de 15 en 15 minutos: ahí mismo eliges cuánto dura.
• Lo que coincide en el tiempo se ve en paralelo, uno al lado del otro.
• Mueve los eventos de tu calendario desde la Agenda: a otro día o a otra hora, y el cambio llega a Google, Outlook o iCloud.
• Tacha los eventos del calendario como si fueran tareas: solo en Tasks, tu calendario no cambia.
• Las secciones se distinguen mejor de las tareas.
• Al abrir la barra de escribir, una frase de ejemplo: escribiendo se entiende lo mismo que hablando.
```

**What’s New in This Version** (la ficha en inglés)

```
• Dictate from the Lock Screen: a widget (and, on iOS 18, a control, also for the Action button) opens Tasks already listening.
• Hold a task and drop it on the schedule at the time you want, in 15-minute steps: pick how long it takes right there.
• Things that happen at the same time show side by side.
• Move your calendar events from the Agenda: to another day or another time, and the change reaches Google, Outlook or iCloud.
• Check off calendar events like tasks: only in Tasks, your calendar stays as it is.
• Sections stand out more from tasks.
• Open the writing bar to see an example sentence: typing understands everything dictation does.
```

### 9.11 La 1.8 con la compilación 52 (27/10/2026; lo que se envía al final, en §9.12)

Antes de enviar la 1.8 el usuario pidió (27/10/2026) llevar la presentación «a otro nivel»: **bienvenida
nueva** (portada con *Edición 1.8* y el índice de láminas; tres láminas nuevas, *Dictar*, *Horario* y *La
cesta*, y *Lugares* con el aviso al alejarse; versión 7 de la bienvenida, así que quien actualiza ve esas
cuatro con la portada de novedades), **seis capturas nuevas** en español e inglés (`docs/capturas/` y
`en/`: escribir, el horario con la tarjeta de soltar, los tres avisos por lugar, las rutinas, lo que se hace sin
abrir la app y la privacidad en modo oscuro; plantilla editorial con doble filete de oro y el número en
romanos) con los nombres de su gente (Carlota, Sarita, Adriana, Ibán, David, Jorge, Victor, Xoxi, Miguel y
Aitana), y dos optimizaciones (el analizador ya no bloquea el teclado; la tarjeta del horario se carga al
arrastrar). Además de lo de §9.10 (la 49 y la 50), la 1.8 trae lo de la **51**: la cesta, la cinta de horas y
el aviso al alejarse.

Cambian las **capturas** (las seis, en los dos idiomas), las **novedades**, las **notas para la revisión** (§5,
ya actualizadas: "al moverme", la cesta y el widget Dictar) y el **texto promocional** (abajo). Descripción,
palabras clave y privacidad, sin cambios (la privacidad: nada nuevo sale del iPhone; el punto de "al
alejarme" se guarda solo en el dispositivo).

**Antes (en el iPhone)**

1. *TestFlight* → Tasks → **Actualizar** a la **1.8 (52)**. Al abrirla sale la portada *Hay cosas nuevas ·
   Edición 1.8* con el índice y cuatro láminas: tocar el micrófono de *Dictar*, subir «Llamar a Ibán» por
   el horario y arrastrar la cinta, escribir en *La cesta* y arrastrar el punto en *Lugares* hasta que suene
   «Te has alejado 100 m».
2. Lo de la 51 que no se ha probado (§9.10 y CLAUDE.md): la cesta de verdad (el icono con la cifra, escribir
   «pan, leche y 2 kg de arroz», comprar una, «Avisar al llegar a…»), soltar una tarea por debajo del horario
   (la hora corre) y la cinta de la tarjeta, y «Al moverme recuérdame que llame a Raúl» (la píldora
   «ubicando…» → fija, alejarse 100 m).

**En App Store Connect** (https://appstoreconnect.apple.com → **Apps** → *Tasks: tareas y lugares*)

3. **+** junto a *App para iOS* → `1.8` → **Crear** (si la 1.7 sale como *Pendiente de publicación del
   desarrollador*, antes **Publicar esta versión**).
4. **Capturas de pantalla** → iPhone 6,9" → borrar las diez antiguas → arrastrar las seis de `docs/capturas/`
   en orden (`01-escribir` … `06-tuyas`).
5. **Texto promocional** y **Novedades de esta versión**: los de abajo.
6. **Compilación** → **1.8 (52)**. Cifrado: *Ninguno de los algoritmos mencionados*.
7. **Información para la revisión** → **Notas**: las de §5 (pegar entero: ya llevan la cesta, "al moverme" y
   el widget Dictar).
8. **Publicación**: automática. **Guardar**.
9. **English (U.S.)**: capturas de `docs/capturas/en/` (borrar las diez antiguas), **Promotional Text** y
   **What’s New** de abajo. **Guardar**.
10. **Añadir para revisión** → **Enviar a App Review**. Aprobada: subir `MARKETING_VERSION` a 1.9.

**Texto promocional** (170 caracteres como mucho; se cambia sin revisión)

```
Escribe como hablas, suelta cada cosa a su hora, avisos al llegar, al salir o al alejarte, rutinas de un toque y la lista de la compra. Todo en tu iPhone.
```

```
Type it like you talk, drop each thing at its time, alerts when you arrive, leave or move away, one-tap routines and a shopping list. All on your iPhone.
```

**Novedades de esta versión**

```
• Bienvenida nueva: pruébala con el dedo. Y, tras actualizar, solo lo nuevo.
• La cesta: la lista de la compra, aparte de las tareas. «Pan, leche y 2 kg de arroz» son tres filas; táchalas en la tienda, repite lo de siempre de un toque y que avise al llegar al súper.
• «Al moverme recuérdame que llame a Raúl»: un aviso que suena al alejarte 100 m de donde estás.
• Mantén pulsada una tarea y suéltala en el horario a la hora que quieras: una cinta de horas y la duración, ahí mismo. Más allá de la última fila, la hora corre sola.
• Dicta desde la pantalla de bloqueo: un widget (y en iOS 18 un control, también para el botón de acción) abre Tasks ya escuchando.
• Lo que coincide se ve en paralelo, y los eventos de tu calendario se mueven y se tachan desde la Agenda.
• Al abrir la barra de escribir, una frase de ejemplo: escribiendo se entiende lo mismo que hablando.
```

**What’s New in This Version** (la ficha en inglés)

```
• New welcome: try it with your finger. After an update, only what’s new.
• The basket: a shopping list, apart from your tasks. “Bread, milk and 2 kg of rice” becomes three rows; check them off at the store, add the usual with one tap and get an alert when you arrive.
• “Call Raúl when I move”: an alert that goes off once you’re 100 m from where you are.
• Hold a task and drop it on the schedule at the time you want: an hour tape and the duration, right there. Past the last row, the time keeps running.
• Dictate from the Lock Screen: a widget (and, on iOS 18, a control, also for the Action button) opens Tasks already listening.
• Things at the same time show side by side, and your calendar events can be moved and checked off from the Agenda.
• Open the writing bar to see an example sentence: typing understands everything dictation does.
```

### 9.12 La 1.8, lo que se envía de verdad (09/11/2026)

La 1.8 no llegó a enviarse con la 52: antes entraron las **estadísticas anónimas** (la 54 las contaba sin
preguntar y **no se envía**; desde la 55 piden permiso) y, al prepararla, el usuario pidió (09/11/2026) la mejor
actualización posible, con la entrada personalizada y las capturas al día:

- **La portada, personal**: a quien ya usa la app la saluda según la hora («Buenas tardes.») y le enseña **su
  cuaderno**: lo hecho, su racha viva más larga (con el emoji de la rutina) y sus lugares, desde cuándo. Sale de
  lo guardado en el iPhone; no viaja nada (`lib/recap.ts`, `CoverLedger`).
- **«Tú decides»**: la última lámina de la bienvenida pregunta por las estadísticas, con una lista de mentira
  cuyos títulos se tachan en gris al tocarla y cada toque deja un punto de calor («3 toques · ni una palabra»), y
  tres respuestas del mismo peso. Quien viene de la 1.7 la ve tras las cuatro láminas nuevas.
- **Una captura más**, `04-cesta`: siete en lugar de seis (§3).
- **Descripción, palabras clave y notas** nuevas (§3, §3.1 y §5): la cesta, el horario, «al moverme» y las
  estadísticas con permiso («sin analítica» ya no era verdad).
- **Privacidad** (§4): los tres tipos de datos de las estadísticas. La política nueva tiene que estar publicada
  (`main`) antes de enviar.

**Antes (en el iPhone)**

1. *TestFlight* → Tasks → **Actualizar** a la **1.8 (57)** (la 56 es el mismo código, desde `capacitor`).
   Ajustes → **Ver la bienvenida**: la portada con tu cuaderno y, al final, *Tú decides* (si aún no has elegido
   estadísticas): tocar la lista y elegir. Lo de la 52 y la 51 que no se haya probado (§9.11).

**En App Store Connect** (https://appstoreconnect.apple.com → **Apps** → *Tasks: tareas y lugares*)

2. **Privacidad de la app**: los tres tipos de datos de las estadísticas (§4) → **Publicar**.
3. **+** junto a *App para iOS* → `1.8` → **Crear** (si ya existe, ábrela).
4. **Capturas de pantalla** → iPhone 6,9" → borrar las que haya → arrastrar las siete de `docs/capturas/` en orden
   (`01-escribir` … `07-tuyas`).
5. **Texto promocional** (§9.11), **Descripción** y **Palabras clave** (§3) y **Novedades de esta versión** (abajo).
6. **Compilación** → **1.8 (57)**. Cifrado: *Ninguno de los algoritmos mencionados*.
7. **Información para la revisión** → **Notas**: las de §5, enteras.
8. **Publicación**: automática. **Guardar**.
9. **English (U.S.)**: capturas de `docs/capturas/en/`, **Promotional Text** (§9.11), **Description** y
   **Keywords** (§3.1) y **What’s New** (abajo). **Guardar**.
10. **Añadir para revisión** → **Enviar a App Review**. Aprobada: subir `MARKETING_VERSION` a 1.9.

**Novedades de esta versión** (salen también en la ficha de versión nueva de la 1.7, una por línea)

```
• La cesta: tu lista de la compra, aparte de las tareas. «Pan, leche y 2 kg de arroz» son tres filas; lo de siempre, de un toque, y te avisa al llegar al súper.
• Mantén pulsada una tarea y suéltala en el horario a la hora que quieras, con una cinta de horas y la duración ahí mismo.
• «Llamar a Raúl al moverme»: un aviso que suena al alejarte 100 m de donde estás.
• Dicta desde la pantalla de bloqueo: un widget (y en iOS 18 un control, también para el botón de acción) abre Tasks ya escuchando.
• Lo que coincide se ve en paralelo, y los eventos de tu calendario se mueven y se tachan desde la Agenda.
• Bienvenida nueva, con tu cuaderno: lo que llevas hecho y tu racha. Tras actualizar, solo lo nuevo, para probarlo con el dedo.
• Si quieres, ayúdame a mejorarla con estadísticas anónimas: tú eliges, nunca lo que escribes, y se cambia en Ajustes.
```

**What’s New in This Version** (la ficha en inglés)

```
• The basket: your shopping list, apart from your tasks. “Bread, milk and 2 kg of rice” becomes three rows; the usual in one tap, and a reminder when you get to the store.
• Hold a task and drop it on the schedule at the time you want, with an hour tape and the duration right there.
• “Call Raúl when I move”: an alert that goes off once you’re 100 m from where you are.
• Dictate from the Lock Screen: a widget (and, on iOS 18, a control, also for the Action button) opens Tasks already listening.
• Things at the same time show side by side, and your calendar events can be moved and checked off from the Agenda.
• A new welcome with your notebook: what you’ve done and your streak. After an update, only what’s new, to try with your finger.
• If you like, help me improve it with anonymous statistics: your choice, never what you write, and you can change it in Settings.
```

### 9.13 La 1.9: vincular dispositivos y cestas compartidas (15/11/2026)

Tasks en el ordenador vinculado al iPhone, cestas compartidas y la vista de escritorio (`docs/sincronizacion.md`).
La web y el Worker ya están en producción; la app, en **TestFlight 63** (la 62 es el mismo código, desde
`capacitor`; la 61 era la de antes de las láminas y las capturas nuevas). Privacidad (§4, *Otro contenido del usuario*) publicada el 15/11/2026. Cambian la descripción y el
texto promocional (§3 y §3.1), las notas (§5) y **las capturas**: ocho (§3), con el ordenador y las cestas compartidas
en la segunda y la tercera. Y la bienvenida: quien actualiza ve *Hay novedades* con dos láminas, *En tu ordenador* y
*Cestas compartidas* (versión 8 de `PLATE_SINCE`), que se prueban con el dedo.

**Antes (en el iPhone)**: *TestFlight* → Tasks → **Actualizar** a la **1.9 (63)** y probar vincular con el ordenador
y una cesta compartida (el QR con la Cámara, *Abrir en Tasks*, las cifras, *Mandar el enlace*).

**En App Store Connect**

1. Columna izquierda, junto a **App para iOS**, el **+** azul → `1.9` → **Crear**.
2. **Novedades de esta versión** (abajo), **Texto promocional** y **Descripción** (§3). Capturas y palabras clave, sin
   tocar (las copia de la 1.8).
3. **Compilación** → **Añadir compilación** → **1.9 (63)**. Cifrado: *Ninguno de los algoritmos mencionados*.
4. **Información para la revisión** → **Notas**: las de §5, enteras.
5. **Guardar**. Arriba a la derecha, el idioma → **English (U.S.)**: **What’s New** (abajo), **Promotional Text** y
   **Description** (§3.1) → **Guardar**.
6. **Añadir para revisión** → **Enviar a App Review**. Aprobada: subir `MARKETING_VERSION` a 2.0.

**Novedades de esta versión**

```
• Tasks en tu ordenador: ábrelo en diegomolinacatala.github.io/tasks, escanea el código con la cámara del iPhone y verás lo mismo en los dos, al momento.
• Cestas compartidas: crea una para tu piso o tu familia e invita con un código o un enlace. Lo que alguien añade o tacha os llega a todos.
• Todo viaja cifrado de punta a punta: ni nosotros podemos leerlo. Y solo si tú lo vinculas.
```

**What’s New in This Version**

```
• Tasks on your computer: open diegomolinacatala.github.io/tasks, scan the code with your iPhone camera and see the same on both, instantly.
• Shared baskets: create one for your flat or your family and invite with a code or a link. Whatever someone adds or checks off reaches everyone.
• Everything travels end-to-end encrypted: not even we can read it. And only if you link it.
```

### 9.14 La 2.0: las notas (24/12/2026)

La pestaña **Notas** (y sus widgets), la nota de cada tarea y un repaso a fondo de los fallos de lógica. Cambian la
descripción, el texto promocional y las palabras clave (§3 y §3.1), las notas para la revisión (§5) y **las capturas**:
nueve (§3), con `02-notas` en segundo lugar y las cinco pestañas en todas. Quien actualiza ve *Hay novedades* con la
lámina *Notas* (versión 9 de `PLATE_SINCE`). Privacidad (§4): sin cambios.

**En App Store Connect**

1. Columna izquierda, junto a **App para iOS**, el **+** azul → `2.0` → **Crear**.
2. **Capturas**: pestaña *Vistas previas de la app y capturas de pantalla* → **Ver todos los tamaños en «Gestor de
   recursos multimedia»** → **iPhone con Dynamic Island (pantalla grande)**, que es el hueco de 6,9" → **Eliminar
   todo** (las ocho que copia de la 1.9; siguen en la biblioteca de componentes) → **Cargar** las nueve de
   `docs/capturas/`, en orden. Arriba a la derecha, el idioma → **Inglés (EE. UU.)** → lo mismo con
   `docs/capturas/en/`. Se guarda solo, y el resto de tamaños las usa.
3. De vuelta en la versión: **Novedades**, **Texto promocional**, **Descripción** y **Palabras clave** (§3).
4. **Información para el equipo de revisión de apps** → **Notas**: las de §5, enteras. **Guardar**.
5. *Información de la página del producto*, a la derecha, el idioma → **Inglés (EE. UU.)** → los mismos cuatro campos
   de §3.1 y la URL de soporte `…/support.html` → **Guardar**.
6. **Compilación** → **Añadir compilación** → la **2.0** más alta (si había otra, antes el **−** rojo de su derecha). La
   lista se carga con la página: si falta la que acaba de procesarse, recargar. Cifrado, si pregunta: *Ninguno de los
   algoritmos mencionados*. **Guardar**.
7. **Añadir a revisión** → comprobar que pone `2.0 (77)` → **Enviar a revisión**. Aprobada: subir `MARKETING_VERSION` a 2.1.

Enviada el 24/12/2026 a las 8:56 con la **77**, publicación automática.

**Novedades de esta versión**

```
• Notas: una pestaña para todo lo demás. Títulos, listas con viñetas o numeradas y casillas que se marcan con el dedo; negrita, resaltado y enlaces.
• Ordénalas en carpetas, fija arriba las que más usas y busca dentro de todas. Lo que eliminas se queda 30 días en Eliminadas, por si acaso.
• De nota a tarea: con un toque, la línea «llamar a Sarita mañana a las 6» pasa a tus tareas con su día y su hora. Y cualquier tarea puede llevar su nota.
• Widgets de Notas para la pantalla de inicio y la de bloqueo, y «Nueva nota» al mantener pulsado el icono, en Siri y en Atajos.
• Si has vinculado tu ordenador, tus notas también están allí, cifradas de punta a punta.
• Entiende más frases: «de 9:00 a 10:30», «el viernes por la noche a las 12», «a las ocho y veinte», «en 2 horas y 30 minutos», «de lunes a jueves».
• Y muchos arreglos: avisos de lo que vale para varios días, un Deshacer que devuelve cada tarea a su sitio, lugares y cestas compartidas, widgets y una sincronización más segura entre dispositivos.
```

**What’s New in This Version**

```
• Notes: a tab for everything else. Titles, bulleted or numbered lists and checkboxes you tick with your finger; bold, highlights and links.
• Keep them in folders, pin the ones you use most and search inside all of them. What you delete stays 30 days in Recently Deleted, just in case.
• From note to task: one tap turns the line “call Sarita tomorrow at 6pm” into a task with its day and time. And any task can have its own note.
• Notes widgets for the Home and Lock Screens, and “New note” when you hold the icon, with Siri and in Shortcuts.
• If you’ve linked your computer, your notes are there too, end-to-end encrypted.
• Understands more: “9:00-10:30”, “Friday at midnight”, “in 2 hours and 30 minutes”, “Monday through Thursday”.
• Plus many fixes: reminders for things that last several days, an Undo that puts every task back in its place, places and shared baskets, widgets and safer sync between devices.
```
