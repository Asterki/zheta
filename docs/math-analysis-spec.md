# Especificación del análisis matemático (M01)

Este documento define qué mide el módulo de análisis matemático de Zheta, qué
subconjunto de Python acepta y cómo deben interpretarse sus resultados. El
analizador simbólico vive en `backend/python/math_analyzer.py` y deriva trabajo
abstracto directamente del AST con SymPy. **No ejecuta el programa analizado.**

## 1. Alcance y límites

El módulo **no promete analizar Python arbitrario**. El contrato cubre funciones
y scripts deterministas que pertenecen al siguiente subconjunto documentado:

- asignaciones simples y aumentadas (`x = e`, `x += e`);
- expresiones aritméticas y lógicas sobre escalares y colecciones acotadas;
- `if` / `elif` / `else`, modelados con la cota superior de sus ramas;
- ciclos `for` sobre `range(...)` con cotas simbólicas o constantes;
- ciclos `for` sobre colecciones cuya longitud sea conocida o representable por
  un símbolo (`len(coleccion)`);
- primitivas documentadas en la tabla de costos: `len`, `sum`, `min`, `max`,
  `sorted`, `append`, `pop`, `insert`, `sort`, indexación, slicing y
  comparaciones;
- funciones deterministas seleccionadas por `functionName` o, si el módulo sólo
  contiene una función, la única función del archivo.

Quedan **fuera del alcance**:

- `eval`, `exec`, `compile`, `getattr`, `setattr`, `globals`, `locals`,
  `__import__` y cualquier forma de metaprogramación;
- concurrencia, `async` / `await`, hilos y procesos;
- E/S (`print`, `input`, `open`, red, archivos) como parte del costo modelado;
- ciclos `while` cuya cota no pueda demostrarse desde el AST;
- comprensiones, lambdas y generadores como unidades de costo internas;
- clases, metaclases, decoradores cuyos efectos ocurran fuera del cuerpo
  analizado;
- mutación de variables que participan en la cota o en la variable de control de
  un ciclo;
- `break`, `return` y `continue` como caminos exactos (se modelan como cotas
  superiores y se documentan como supuestos).

Cuando el analizador encuentra una construcción fuera del subconjunto, no
inventa una complejidad: agrega una entrada en `unsupportedConstructs` con
`blockId`, `reason`, `detail` y `sourceSpan`, y el resultado global pasa a
`resultKind = "unknown"` cuando corresponde.

## 2. Trabajo abstracto frente a ejecución observada

El análisis matemático produce **trabajo abstracto** y una **cota de memoria
auxiliar**. Ninguno de los dos es una medición de tiempo o de memoria real.

| Magnitud | Origen | Unidad | Interpretación |
| --- | --- | --- | --- |
| Trabajo abstracto `T(n)` | AST + SymPy (M02) | operaciones elementales adimensionales | Cantidad modelada de operaciones, independiente de la máquina |
| Memoria auxiliar `S(n)` | AST + SymPy (M02) | celdas/referencias abstractas | Asignaciones nuevas del código, sin contar las entradas |
| Tiempo observado | Runner real (E04) | segundos o milisegundos *wall-clock* | Medición empírica afectada por hardware, sistema operativo y carga |
| Memoria observada | Runner real | bytes o MB | Uso de memoria medido, no derivado del AST |

`T(n)` no es una predicción de segundos. Un factor constante del modelo RAM
puede corresponder a costos muy distintos en CPython. La comparación entre
`T(n)` y las mediciones E04 es una **validación empírica en un rango acotado**,
nunca una demostración de la complejidad del programa.

### Memoria auxiliar

`S(n)` cuenta estructuras creadas por el código: literales de colección,
comprensiones, copias (`sorted`, `list`, `set`) y crecimiento por
`append`/`add`/`insert` sobre colecciones locales. Las colecciones de entrada se
consideran referencias y no se suman a la memoria auxiliar. La respuesta incluye
`memoryExpression` y `asymptoticSpaceBound`; cada bloque incluye
`spaceExpression`.

Ejemplos:

```python
def build(n):
    values = [0] * n      # S(n) = Θ(n)
    for i in range(n):
        values[i] = i
    return values
```

```python
def solve(grid):
    filas = len(grid)
    columnas = len(grid[0])
    dp = [[0] * columnas for _ in range(filas)]  # S(n,m) = Θ(n*m)
    ...
```

Los ciclos `while` cuya cota no puede demostrarse siguen marcándose como
`unbounded_loop`. En ese caso el tiempo puede quedar como `unknown`, pero la
memoria ya asignada por el código previo se conserva cuando es derivable.

## 3. Tamaño de entrada y familias de instancia

El tamaño se parametriza con símbolos enteros no negativos:

- **Colecciones:** `n = len(coleccion)` (o `len_nombre` cuando hay varias). Para
  una matriz se usan sus dimensiones, por ejemplo `filas` y `columnas`, o
  `n * m` si el problema se define por celdas.
- **Escalares numéricos:** el valor del parámetro se usa como tamaño sólo cuando
  el problema lo define así; un escalar genérico sigue siendo un símbolo.
- **Entradas múltiples:** se usan `n`, `m`, `p`, etc., y el modelo conserva cada
  símbolo en la expresión final.

Para cada problema se distinguen cuatro familias de instancia:

| Familia | Descripción | Efecto esperado |
| --- | --- | --- |
| Borde | `n = 0`, `n = 1`, rangos vacíos como `range(5, 2)` | Debe producir cero o el costo mínimo real del caso |
| Favorable | Mejor caso (por ejemplo, el elemento buscado aparece primero) | Menor frecuencia de ejecución de las ramas costosas |
| Adversarial | Peor caso (por ejemplo, el elemento no aparece) | Mayor frecuencia de ejecución de las ramas costosas |
| Uniforme | Caso promedio bajo una distribución declarada | Estimación, nunca una cota exacta sin supuestos |

La suite de validación compartida incluye ejemplos de `n = 0`, `n = 1`, rangos
vacíos, entradas distintas del mismo tamaño `n` y ciclos triangulares.

## 4. Frecuencia frente a costo unitario

El modelo separa explícitamente cuántas veces se ejecuta una operación de cuánto
cuesta cada ejecución:

$$
T(n) = \sum_{i \in S} f_i(n) \cdot c_i
$$

- `S` es el conjunto de sitios de costo (sentencias, cuerpos de ciclo, ramas);
- `f_i(n)` es la **frecuencia** de ejecución del sitio `i`;
- `c_i` es el **costo unitario** de una ejecución del sitio `i`.

Cada bloque expuesto por la API incluye `frequencyExpression` y
`unitCostExpression`; `rawExpression` conserva la sumatoria sin simplificar y
`simplifiedExpression` guarda la forma cerrada. Ejemplo:

```text
rawExpression:        Sum(1, (k, 0, n - 2))
frequencyExpression:  n - 1
unitCostExpression:   1
simplifiedExpression: n - 1
```

## 5. Costos asumidos (RAM uniforme adaptado a CPython)

El modelo usa costos unitarios adimensionales y costos asintóticos cuando la
operación depende del tamaño de una colección. Son **supuestos del modelo**, no
mediciones de CPython.

| Operación | Costo unitario asumido | Costo asintótico | Nota |
| --- | --- | --- | --- |
| Asignación simple `x = e` | `1` más el costo de `e` | `O(1)` si `e` es acotada | No se modela el recolector de basura |
| Aritmética/lógica de enteros acotados | `1` | `O(1)` | Enteros de precisión arbitraria quedan fuera del costo unitario |
| Indexación `seq[i]` | `1` | `O(1)` para listas/arreglos | No se modela localidad de caché |
| `len(seq)` | `1` | `O(1)` | |
| `list.append(x)` / `list.pop()` | `1` | `O(1)` amortizado | |
| `list.insert(0, x)` / `list.pop(0)` | longitud de la lista | `O(n)` | Desplazamiento lineal |
| `x in list` | longitud de la lista | `O(n)` | |
| `x in dict` / `x in set` | `1` | `O(1)` esperado | No es una garantía de peor caso |
| Slicing `seq[a:b]` | tamaño del segmento | `O(k)` | |
| `list.sort()` / `sorted(seq)` | `n log n` | `O(n log n)` | Comparaciones unitarias |
| Concatenación `s1 + s2` | `\|s1\| + \|s2\|` | `O(\|s1\| + \|s2\|)` | Las cadenas son inmutables |
| `range(a, b, s)` | `1` para construir el rango | `O(1)` | El costo real está en iterar |
| `sum`, `min`, `max` sobre un iterable | longitud del iterable | `O(n)` | |
| Llamada no modelada | `1` y `unmodeled_call` | `unknown` | No se inventa una cota |

Los ciclos `for` no cobran un costo adicional por el encabezado: el costo del
cuerpo se multiplica por la frecuencia de iteración. Esta decisión mantiene
expresiones como `n(n-1)/2` para el ciclo triangular.

## 6. Taxonomía de resultados

| `resultKind` | Significado |
| --- | --- |
| `exact` | La expresión es exacta bajo los supuestos declarados |
| `upper_bound` | La expresión es una cota superior; puede incluir ramas, `break` o `return` |
| `best_case` | La expresión describe el mejor caso |
| `worst_case` | La expresión describe el peor caso |
| `estimate` | Estimación con supuestos distribucionales o de costo adicionales |
| `unknown` | No se puede derivar una expresión confiable para el subconjunto |

La API devuelve además `bestCaseExpression`, `worstCaseExpression` y
`asymptoticUpperBound` cuando están disponibles. Un resultado `upper_bound` no es
un resultado `exact` aunque ambas ramas tengan la misma expresión.

## 7. Límites de incertidumbre

`unknown` es una categoría epistémica, no una expresión asintótica:

- **`unknown` no significa `O(1)`.** Un bloque desconocido puede ejecutar mucho
  trabajo; simplemente no se puede acotar con las reglas actuales.
- **`unknown` no significa `∞`.** Tampoco demuestra que el programa no termine.
  Un `timeout` de ejecución es evidencia operacional, no una prueba de no
  terminación.

Los motivos posibles son `unmodeled_call`, `unbounded_loop`,
`loop_bound_mutated`, `non_constant_step`, `dynamic_construct` y
`unsupported_syntax`. Cada motivo incluye un `sourceSpan` para que el frontend
pueda señalar el fragmento exacto.

## 8. Ejemplos manuales

### 8.1 Lineal con ramificación: búsqueda lineal

```python
def linear_search(values, target):
    for i in range(len(values)):
        if values[i] == target:
            return i
    return -1
```

Supuestos: `n = len(values)`, indexación y comparación unitarias, `return`
modelado como cota superior.

1. Cada iteración evalúa la condición: costo `c_test`.
2. La rama favorable ejecuta un `return`: costo `c_return`.
3. En el peor caso el ciclo completa `n` iteraciones y agrega el `return -1`
   final: costo `c_final`.

$$
T_{\text{peor}}(n) = n(c_{\text{test}} + c_{\text{return}}) + c_{\text{final}}
= 2n + 1 \quad \text{con } c_i = 1
$$

El mejor caso ejecuta una iteración y retorna: `T_mejor(n) = 2`. El resultado es
`O(n)` en el peor caso, no una constante.

### 8.2 Secuencial: dos ciclos consecutivos

```python
def sequential(n, m):
    for i in range(n):
        x = 1
    for j in range(m):
        y = 1
```

1. El primer ciclo ejecuta su cuerpo `n` veces: costo `n`.
2. El segundo ciclo ejecuta su cuerpo `m` veces: costo `m`.
3. Los bloques son disjuntos en el tiempo, así que sus costos se suman.

$$
T(n,m) = n + m
$$

Asintóticamente es `O(n + m)`. No se puede reducir a `O(n)` sin saber la relación
entre `n` y `m`.

### 8.3 Anidado rectangular `n × m`

```python
def rectangular(n, m):
    for i in range(n):
        for j in range(m):
            x = 1
```

1. El ciclo interno ejecuta `m` operaciones por cada valor de `i`.
2. El ciclo externo repite ese bloque `n` veces.

$$
T(n,m) = \sum_{i=0}^{n-1} \sum_{j=0}^{m-1} 1
= \sum_{i=0}^{n-1} m
= n \cdot m
$$

Un anidamiento con cota interna constante, por ejemplo `range(5)`, produce
`5n` y grado 1: **no se deduce complejidad contando niveles de anidamiento**.

### 8.4 Anidado triangular

```python
def triangular(n):
    for i in range(n - 1):
        for j in range(i + 1, n):
            x = 1
```

1. Para un `i` fijo, `j` recorre `i + 1, ..., n - 1`; hay `n - i - 1`
   iteraciones.
2. El ciclo externo recorre `i = 0, ..., n - 2`.

$$
T(n) = \sum_{i=0}^{n-2} (n - i - 1)
= \sum_{k=1}^{n-1} k
= \frac{n(n-1)}{2}
$$

Para `n = 0` y `n = 1` la fórmula da `0`, consistente con un rango vacío. La
cota asintótica es `O(n^2)`.

## Contrato HTTP

Los endpoints se exponen bajo `/api/math-analysis`:

- `POST /analyze` → `mathAnalysisRequestSchema` → `mathAnalysisResultSchema`;
- `POST /fit-curves` → observaciones E04 → ajuste experimental (M03);
- `POST /validate-suite` → suite compartida o casos personalizados (M04);
- `GET /demo` → reporte con los tres pilares separados (M04).

Los esquemas viven en `shared/src/schemas/mathAnalysis.schema.ts`,
`curveFitting.schema.ts` y `mathValidation.schema.ts`; los contratos HTTP en
`shared/src/api/mathAnalysis.api.ts`.
