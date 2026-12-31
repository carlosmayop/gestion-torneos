TOURNAMENT MANAGER — PROTOTIPO PWA

CONTENIDO
- index.html, styles.css, app.js: aplicación
- manifest.webmanifest: instalación como PWA
- sw.js: caché offline
- icon.svg: icono
- sync.js: sincronización entre dispositivos
- cloud.js: Firebase empaquetado (generado; no se edita). Su código está en cloud.src.js
- firebase-config.js: configuración de tu proyecto de Firebase
- firestore.rules: reglas de acceso para pegar en la consola de Firebase

PRUEBA EN WINDOWS
1. Descomprime la carpeta.
2. La PWA y el modo offline requieren servirse desde localhost o HTTPS (no abrir index.html con doble clic).
3. Si tienes Python instalado, abre CMD dentro de la carpeta y ejecuta:
   python -m http.server 8000
4. En Chrome abre http://localhost:8000
5. Para comprobar el modo offline, abre DevTools > Application > Service Workers y activa Offline después de cargar la página.

INSTALAR EN ANDROID
1. Publica el contenido de esta carpeta en un alojamiento HTTPS estático.
2. Abre esa dirección en Chrome Android.
3. Menú ⋮ > Instalar aplicación o Añadir a pantalla de inicio.
4. Abre la app una vez conectada para que se guarden los archivos; después funcionará sin conexión.

DATOS
Los torneos se guardan automáticamente en el almacenamiento local del navegador (localStorage). Sin configurar Firebase no se envían a ningún servidor y, si borras los datos del navegador, puedes perder los torneos. Con la sincronización activada también se guardan en tu proyecto de Firebase.

SINCRONIZACIÓN: PUESTA EN MARCHA (una sola vez)
Los nombres de los menús de Firebase pueden variar un poco.
1. Entra en https://console.firebase.google.com y crea un proyecto. El plan gratuito (Spark) es suficiente.
2. Authentication > Sign-in method: activa "Correo electrónico/contraseña".
3. Authentication > Users > Agregar usuario: crea tu usuario con una contraseña que no uses en otro sitio. Copia su UID.
4. Firestore Database > Crear base de datos: edición Standard, una ubicación europea y modo de producción.
5. Firestore Database > Reglas: pega el contenido de firestore.rules, cambia ADMIN_UID por tu UID y publica.
6. Configuración del proyecto > Tus apps > Web (</>): registra una app, sin Firebase Hosting. Copia el objeto firebaseConfig en firebase-config.js, en lugar de null.
7. Sube todos los archivos a un repositorio de GitHub y activa Settings > Pages > Deploy from a branch > main / (root).
8. Abre la dirección https://USUARIO.github.io/REPOSITORIO/ en cada dispositivo y pulsa INICIAR SESIÓN arriba a la derecha.
- La apiKey de Firebase puede estar en un repositorio público: solo identifica el proyecto. El acceso lo controlan las reglas. La contraseña no se escribe en ningún archivo.
- Los torneos guardados en otra dirección (por ejemplo, localhost) no aparecen en la nueva, porque cada dirección tiene su propio almacenamiento. Para subirlos, abre la aplicación actualizada en la dirección antigua e inicia sesión también allí.

CUENTAS PARA OTRAS PERSONAS (por invitación)
1. En Firebase, Authentication > Users > Agregar usuario: escribe el correo de la persona y una contraseña larga al azar. No hace falta que se la des.
2. Envíale la dirección de la aplicación. Allí pulsa INICIAR SESIÓN, escribe su correo y pulsa "Primera vez o contraseña olvidada" para recibir un enlace y elegir su contraseña.
- Cada cuenta ve y modifica solo sus torneos. No hay que cambiar las reglas al añadir personas.
- Para quitar el acceso, inhabilita al usuario en Authentication > Users. Puede tardar hasta una hora en hacer efecto.
- Eliminar un usuario no elimina sus torneos: se borran en Firestore > Datos > torneos (campo owner = su UID).
- El administrador del proyecto puede ver los torneos de todas las cuentas desde la consola.
- Mantén desactivada la creación de cuentas en Authentication > Settings > User actions.
- Los torneos creados sin iniciar sesión se quedan en el dispositivo; al entrar, la aplicación pregunta si se añaden a la cuenta.
- Al cerrar sesión se quita del dispositivo la copia de los torneos de la cuenta, salvo que haya cambios sin subir.

SINCRONIZACIÓN: FUNCIONAMIENTO
- Los cambios se suben solos y aparecen en directo en los demás dispositivos con la sesión iniciada.
- Sin conexión se puede seguir editando; los cambios se suben al recuperarla.
- Si se cambia el mismo torneo en dos dispositivos antes de sincronizar, se conservan las dos versiones: la de la nube y una "(copia de este dispositivo)".
- Al eliminar un torneo se elimina en todos los dispositivos.
- Compartir (dentro de un torneo) crea un enlace de solo consulta. Quien lo abre ve los resultados en directo sin registrarse. "Dejar de compartir" lo desactiva.

ALCANCE DEL PROTOTIPO
- Crea grupos, calendario todos contra todos, jornadas y tabla de clasificación.
- Guarda resultados de grupos y eliminatorias.
- Permite configurar clasificados por grupo.
- Los cruces enfrentan a los mejores clasificados con los peores y separan todo lo posible a los primeros de grupo.
- El primero y el segundo de un mismo grupo van en mitades opuestas del cuadro: solo pueden encontrarse en la final.
- El cuadro solo se puede generar cuando han terminado todos los partidos de grupos.
- En empate eliminatorio, introduce el marcador de desempate como resultado final.
- Los grupos con número impar de equipos incluyen una jornada con descanso.

SISTEMAS DE PUNTUACIÓN
- Tradicional: suma puntos por victoria/empate.
- Por marcador: cada equipo suma a la clasificación los puntos anotados en el resultado (ej. 3-2 suma 3 y 2).
- En el modo por marcador, un partido termina cuando un equipo alcanza el límite configurado (ej. 5-3). El sistema valida ese límite.
- En la fase de grupos se admiten además empates sin llegar al límite (ej. 1-1 con un máximo de 2). En las eliminatorias, no.

MÁXIMO DE PUNTOS POR RONDA EN ELIMINATORIAS
- En la fase eliminatoria se puede configurar un límite de puntos independiente para cada ronda.
- Por defecto, cada ronda hereda el máximo definido al crear el torneo.
- El máximo se puede cambiar antes de introducir resultados en esa ronda; al registrar el primer resultado queda bloqueado para proteger los marcadores guardados.

CUADRO ELIMINATORIO
- Las flechas indican a qué partido pasa cada ganador; se iluminan cuando el partido termina.
- Pulsando un partido se añade o edita su resultado.
- Se puede ver el cuadro completo o desde una ronda concreta, y cambiar el zoom o ajustarlo al ancho.
- Con más de 16 partidos en la primera ronda, el cuadro se abre desde la ronda que se está jugando.
- Límites: 256 equipos, 64 grupos, 4000 partidos de grupo y 128 clasificados (64 partidos en la primera ronda).

EDITAR RESULTADOS CON EL CUADRO YA GENERADO
- Si el cambio altera quién se clasifica o quién avanza, el cuadro se actualiza y se borran solo los resultados que dependían de ello. Los demás cruces no se mueven.
- Antes de borrar se muestra la lista de resultados afectados. Si se cancela, no cambia nada.

ACTUALIZAR cloud.js (opcional)
npm install firebase esbuild
npx esbuild cloud.src.js --bundle --format=esm --minify --target=es2020 --outfile=cloud.js

CAMPOS Y PRÓXIMOS PARTIDOS
- El número de campos se indica al crear el torneo. En la pestaña Próximos se pueden añadir, renombrar, cerrar o quitar en cualquier momento.
- Cada campo disponible tiene un partido en juego. Al guardar su resultado entra el siguiente partido de la lista.
- Se muestran el doble de partidos que campos disponibles (como mínimo 4), contando los que están en juego.
- Cada grupo juega sus jornadas en orden: no empieza un partido de una jornada mientras quede en espera alguno de la anterior.
- El orden reparte los partidos para que todos los grupos acaben más o menos a la vez: los grupos más grandes juegan más a menudo.
- Un equipo nunca está en dos campos a la vez y se evita, si es posible, que juegue dos partidos seguidos.
- El orden solo se recalcula si cambia el número de campos disponibles.
- Al terminar los grupos y generar el cuadro aparecen los partidos de eliminatorias con los dos equipos conocidos.
- En los torneos creados antes de esta versión, la pestaña pide primero el número de campos.

COMPLETAR EL CUADRO
- Si los clasificados no son 2, 4, 8, 16..., se elige cómo llegar al siguiente tamaño de cuadro. Se elige al crear el torneo y se puede cambiar antes de generar las eliminatorias.
- Mejores no clasificados: entran los mejores equipos que se habían quedado fuera (primero por posición en su grupo).
- Exentos: los mejores clasificados pasan la primera ronda sin jugar.
- Si no quedan suficientes equipos sin clasificar, solo se pueden usar exentos.
- Entre grupos se comparan la posición y después las medias por partido de puntos y criterios de desempate, porque puede haber grupos de distinto tamaño. El enfrentamiento directo no se aplica.
- Con varios grupos se evita, si es posible, que dos equipos del mismo grupo se crucen en las primeras rondas.

CRITERIOS DE DESEMPATE
- Se configuran al crear el torneo, en tres prioridades ordenadas y sin repetir.
- Opciones: enfrentamiento directo, diferencia de goles/puntos, goles/puntos a favor, victorias y orden alfabético.
- Los puntos de la clasificación siguen siendo el criterio principal. Los criterios configurados se aplican cuando hay igualdad de puntos.
- En enfrentamiento directo se hace una miniliga con los partidos entre todos los equipos empatados: puntos, diferencia y goles/puntos a favor. Si separa a algunos, se repite entre los que sigan empatados; si no separa a nadie, se pasa al siguiente criterio.

HERRAMIENTA DE PRUEBAS (v6)
- En la pestaña Partidos hay un botón que genera marcadores aleatorios solo para los partidos de grupo pendientes.
- En la pestaña Eliminatorias, cada ronda tiene su propio botón. Se activa cuando se conocen los dos equipos de algún partido pendiente de esa ronda.
- El cuadro no se genera solo: hay que pulsar "Generar eliminatorias" al terminar los grupos.
- Conserva los resultados que ya existían. Pide confirmación antes de ejecutarse.

ALMACENAMIENTO
- Los torneos se guardan automáticamente en localStorage del navegador, bajo la clave tm_tournaments_v1.
- El almacenamiento pertenece al perfil y al navegador/dispositivo donde se creó el torneo; solo se sincroniza si inicias sesión (ver SINCRONIZACIÓN).
- Si se abre la aplicación desde otra dirección/origen, otro navegador o una ventana de incógnito, se verá un almacenamiento distinto.
- Borrar los datos del sitio o los datos del navegador puede eliminar los torneos. Para conservarlos, no borres los datos del sitio.
