# NEON RACER (IG - semana 11)

Juego de carreras contrarreloj frenético,
de estética neón/cyberpunk y con una nave flotante,
inspirado en
[*F-Zero*](https://es.wikipedia.org/wiki/F-Zero).
Es un prototipo hecho con **three.js**, **Ammo.js** (física) y **tween.js** (animaciones).

El jugador pilota una nave espacial por un circuito cerrado sobre un fondo espacial.
La carrera son **3 vueltas** con salida parada y cuenta atrás de 3 segundos.
El cronómetro registra el tiempo total, 
el de la vuelta actual y la división (*split*) de cada vuelta completada,
con su diferencia respecto a la mejor vuelta.

Cosas que se pueden hacer en el juego:

- Acelerar, frenar y marchar atrás.
- Girar con una inclinación lateral (roll) de la nave.
- **Derrapar** para tomar las curvas cerradas. Un derrape largo da un mini-turbo.
- Pasar por los **pads de turbo** repartidos por la pista.
- Chocar contra las barreras, con chispas y sacudida de cámara.

### Controles

| Acción | Teclas |
|---|---|
| Acelerar | `W` / `↑` |
| Frenar / marcha atrás | `S` / `↓` |
| Girar | `A` `D` / `←` `→` |
| Derrapar (mientras se gira) | `Espacio` / `Shift` |
| Recolocar la nave en la pista | `R` |
| Activar/desactivar bloom | `B` |
| Reiniciar al terminar | `Enter` |

### Demo
[Vídeo](demo.mp4)

## Estructura del proyecto

```
package.json
src/
  index.html
  main.js       arranque, bucle, cámara, carrera
  track.js      circuito: spline, mallas y colisiones
  ship.js       modelo de la nave y vehículo hover
  hud.js        interfaz HTML/CSS
  fx.js         partículas, estrellas, suelo, torres
  textures.js   texturas procedurales (canvas)
```

## Qué hace cada módulo

### `main.js` — orquestación
- Espera a que **Ammo se inicialice de forma asíncrona** antes de arrancar nada.
- Crea el renderer, la escena, la cámara, las luces y el postprocesado. También crea el mundo físico, la pista, la nave, el HUD y los efectos.
- Gestiona la entrada de teclado, el redimensionado de ventana y la máquina de estados de la carrera: `countdown → racing → finished`.
- En cada frame ejecuta, por este orden: `ship.update` (control) → `world.stepSimulation` (física) → `ship.sync` (visuales) → partículas → lógica de vueltas y pads → cámara → render.
- Cuenta las vueltas con un **progreso acumulado con signo** a lo largo de la pista. La meta solo puntúa hacia delante y no dispara al arrancar ni al dar marcha atrás.
- Implementa la cuenta atrás y los efectos de cámara con tween.js.

### `track.js` — circuito
- Define la trayectoria sobre 22 puntos de control en 3D.
- **Calibra la longitud** con una búsqueda binaria sobre la escala del circuito. Un modelo simple de velocidad (limitada por la curvatura, con aceleración y frenada acotadas) estima la vuelta y la ajusta a unos **88 s**. Se cambia con la constante `TARGET_LAP`.
- Construye la geometría visual: asfalto con rejilla, bordes de neón alternando cian y magenta, línea central discontinua, barreras con degradado aditivo, pads de turbo, línea de meta con tablero y arco.
- Crea la **física estática** de la pista (ver sección Ammo).

### `ship.js` — nave y vehículo
- **Modelo**: fuselaje, morro, cabina de cristal, alas en flecha, aleta, y llamas animadas, y un resplandor bajo el casco.
- **Vehículo hover** sobre Ammo (ver sección Ammo): suspensión, aceleración, frenada, giro, agarre, derrape y turbo.
- **Animación visual**: roll, yaw y pitch suavizados, con más roll y yaw al derrapar. Emite partículas de escape y chispas de derrape (cian en un derrape corto, magenta o amarillo cuando ya da turbo).
- Detecta choques por la pérdida brusca de velocidad. Si la nave se sale de la pista, la recoloca en el último punto seguro.

### `hud.js` — interfaz
HTML/CSS superpuesto, con estilos inyectados desde JS:

- Vuelta actual de 3, tiempo total y tiempo de vuelta.
- Velocímetro con barra.
- Panel de **divisiones** con tiempo de vuelta, acumulado y diferencia con la mejor vuelta.
- Cuenta atrás central, mensajes de vuelta y turbo, y pantalla final.
- Minimapa en canvas 2D, con el trazado dibujado una vez en un canvas auxiliar.

### `fx.js` — efectos y escenario
- `Particles`: pool circular de 700 partículas en un único `THREE.Points`, con mezcla aditiva.
- `SpeedStreaks`: 160 líneas de velocidad (`LineSegments`) que se reciclan delante de la nave y se alargan con la velocidad.
- `makeStars`: 2500 estrellas de colores sobre una esfera que sigue a la cámara.
- `makeGround`: suelo con rejilla magenta bajo la pista.
- `makeScenery`: torres de neón con `InstancedMesh` (una sola draw call), colocadas fuera de la pista.

### `textures.js` — texturas procedurales
Todas las texturas se dibujan con `<canvas>` y se envuelven en `CanvasTexture`: asfalto con rejilla, suelo, destello radial, flechas de los pads y línea de meta. No hay recursos externos.

## Uso de three.js

Three.js es el motor de render y de escena. Todo lo visual se construye por código, sin modelos ni imágenes externas.

- **Renderer y cámara**: `WebGLRenderer` con `PerspectiveCamera`, `FogExp2` para dar profundidad y resize dinámico. La cámara de persecución sigue a la nave con suavizado exponencial. Su vector "arriba" se interpola hacia la normal del suelo para acompañar peraltes y rampas. El campo de visión, el desplazamiento lateral y el temblor dependen de la velocidad y de los eventos de juego.
- **Geometría procedural**:
  - La pista es una `CatmullRomCurve3` muestreada por longitud de arco. Sobre ella se construyen "cintas" con `BufferGeometry` (posiciones, colores por vértice, UV e índices) para asfalto, bordes, barreras y línea central.
  - La nave usa esferas escaladas, conos, un `ExtrudeGeometry` a partir de un `Shape` para las alas, cilindros y toros.
- **Materiales**: `MeshBasicMaterial` con color por vértice para todo lo neón, de modo que no requiere luces y es barato. Se usa `AdditiveBlending` en barreras, pads, partículas y llamas para el brillo. `MeshStandardMaterial` se reserva para el casco de la nave, iluminado por una `HemisphereLight` y una `DirectionalLight`.
- **Orientación con marcos locales**: la orientación de la nave, de los pads, de la línea de meta y del resplandor se calcula con `Matrix4.makeBasis` y `Quaternion.setFromRotationMatrix` a partir de los vectores derecha, arriba y adelante. El giro se hace con `Vector3.applyAxisAngle` sobre la normal del suelo.
- **Rendimiento**:
  - `InstancedMesh` para las torres.
  - Un único `Points` para todas las partículas.
  - Vectores temporales reutilizados para no generar basura.
  - Pixel ratio limitado a 2.

## Uso de Ammo.js (`ammojs-typed`)

Ammo.js aporta las colisiones y el movimiento de la nave. No se usa un `btRaycastVehicle`: el vehículo es un modelo hover propio, apoyado en Ammo para la detección de colisiones y el contacto con las barreras. Esto da un comportamiento mucho más estable a altas velocidades.

### Pista: física estática
- Para cada tramo se crean cajas estáticas (`btBoxShape`) orientadas con el marco de la pista: un **suelo grueso** y **dos barreras**.
- El grosor del suelo y el solape de las cajas (un 35 % más largas que el tramo) evitan que la nave atraviese la pista o se cuele entre tramos, incluso en curvas cerradas.
- Todas las cajas comparten solo dos formas (`floorShape` y `wallShape`), lo que ahorra memoria. Son unos 1900 cuerpos estáticos.
- Se usan **grupos de colisión**: suelo = 1, barreras = 2, nave = 4. La nave colisiona con grupos 1 y 2 (máscara 3). Las barreras tienen fricción 0 para que la nave se deslice y no se frene en seco.

### Nave: cuerpo dinámico
- Es una `btSphereShape` de 1 m y 200 kg, con `setAngularFactor(0,0,0)`. La física solo gobierna la traslación, y la orientación (rumbo, roll, pitch) la controla el código, lo que evita vuelcos inestables.
- Tiene **CCD** (`setCcdMotionThreshold` y `setCcdSweptSphereRadius`) para no atravesar barreras a alta velocidad, y está marcada con `DISABLE_DEACTIVATION`.

### Control con velocidad y suspensión hover
Cada frame, antes de simular:

1. **Raycast al suelo**: `ClosestRayResultCallback` lanzado a lo largo de la normal con `m_collisionFilterMask = 1`, para que solo golpee el suelo y no las barreras. Devuelve la altura sobre la pista y la normal real. Esa normal, suavizada, es la referencia de "arriba" y permite peraltes y rampas.
2. **Suspensión**: un muelle-amortiguador sobre la normal mantiene la nave a unos 1,9 m del suelo.
3. **Conducción**: la velocidad se descompone en componente normal, longitudinal y lateral. Se actualiza el rumbo y se aplica la aceleración con una curva asintótica hacia la velocidad máxima, además de frenada, turbo y agarre lateral.
4. **Derrape**: baja el agarre lateral y sube la velocidad de giro, de modo que el rumbo gira más rápido que la velocidad y la nave se desliza.
5. El resultado se escribe con `setLinearVelocity`.

Se controla la velocidad directamente en lugar de aplicar fuerzas, porque Bullet borra las fuerzas tras cada subpaso y eso daría un control irregular.

### Paso de simulación
`stepSimulation(dt, 10, 1/120)`: subpasos fijos de 1/120 s, hasta 10 por frame, con `dt` limitado a 1/30 s. Tras el paso, el control compara la velocidad ordenada con la real. Una caída brusca se interpreta como **choque** y dispara chispas y sacudida de cámara.

### Gestión de memoria
Ammo usa el heap de Emscripten, y los objetos no se liberan solos:

- Cada `btVector3`, `btTransform`, `btQuaternion` o `btRigidBodyConstructionInfo` temporal se libera con `Ammo.destroy` tras usarse.
- El callback del raycast se crea y se destruye cada frame.
- Los vectores y transformaciones de la nave se crean una sola vez y se reutilizan.
- `track.dispose()` y `ship.dispose()` retiran y destruyen cuerpos, formas y motion states.

## Uso de tween.js (18.6.4)

- **Cámara**: al activar el turbo, el campo visual sube hasta +20° en 180 ms y vuelve en 1,5 s. Al entrar en derrape, la cámara se desplaza lateralmente en 250 ms y vuelve en 400 ms. En los choques, el temblor decae en 350 ms.
- **Cuenta atrás**: cuatro tweens encadenados con `delay` (3, 2, 1 y ¡YA!) animan escala y opacidad. El último desbloquea la nave y arranca el cronómetro.
- **HUD**: los mensajes ("VUELTA 1", "¡TURBO!", "¡META!") aparecen y se desvanecen con tweens. `TWEEN.update()` se llama una vez por frame.

## Fuentes y referencias

- three.js: documentación y ejemplos oficiales — <https://threejs.org/docs/> (`CatmullRomCurve3`, `BufferGeometry`, `InstancedMesh`, `EffectComposer`, `UnrealBloomPass`).
- Ammo.js (puerto de Bullet a JavaScript) — <https://github.com/kripken/ammo.js>. Paquete de tipos usado: `ammojs-typed` (npm).
- Bullet Physics, para los conceptos de grupos y máscaras de colisión, CCD y subpasos fijos — <https://pybullet.org>.
- tween.js — <https://github.com/tweenjs/tween.js>.
- Parcel v1 — <https://v1.parceljs.org>.
- Inspiración de diseño: la serie *F-Zero* (Nintendo). No se usa ningún asset ni código de terceros: texturas, modelos y trazado son originales.

## Asistencia con herramientas de IA

Este proyecto se desarrolló con asistencia de **Claude**:

- Claude generó la arquitectura, el código de los módulos y este README a partir de una especificación detallada: requisitos de juego, versiones exactas de dependencias y formato de entrega. Todo ha sido revisado antes de proceder a la entrega.