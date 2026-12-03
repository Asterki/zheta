# Fundamento teórico y validación cruzada (M04)

Este documento justifica las reglas del analizador simbólico, enumera
contraejemplos que obligan a limitar sus afirmaciones y separa tres pilares que
nunca deben confundirse: la fórmula deductiva, las observaciones empíricas y el
ajuste experimental de curvas.

## 1. Reglas y justificación formal

### 1.1 Aditividad secuencial

Si dos fragmentos `S1` y `S2` se ejecutan consecutivamente y sus conjuntos de
operaciones son disjuntos, entonces

$$
T(S_1; S_2) = T(S_1) + T(S_2).
$$

La justificación es directa: el número total de operaciones elementales de una
concatenación es la suma de las operaciones de cada fragmento. La regla se aplica
a bloques `sequence` y a ciclos consecutivos. Requiere que no exista solapamiento
de operaciones ni una transferencia de control que omita `S2`; por eso una
llamada no modelada convierte el resultado en `unknown`.

### 1.2 Linealidad de sumatorias

Para un ciclo `for` con variable `i` que recorre un conjunto finito `I`,

$$
T_{\text{ciclo}} = \sum_{i \in I} T_{\text{cuerpo}}(i).
$$

Si `T_cuerpo(i)` no depende de `i`, la suma se reduce a `|I| · T_cuerpo`. Si
depende, se conserva la sumatoria y se simplifica con SymPy. Las constantes
multiplicativas salen de la suma:

$$
\sum_{i \in I} c \cdot g(i) = c \cdot \sum_{i \in I} g(i).
$$

Esto explica el caso triangular:

$$
\sum_{i=0}^{n-2} \sum_{j=i+1}^{n-1} 1
= \sum_{i=0}^{n-2} (n-i-1)
= \frac{n(n-1)}{2}.
$$

La regla sólo es válida si la cota y la variable de control no se mutan dentro
del ciclo. El analizador verifica asignaciones y asignaciones aumentadas sobre
esas variables; si detecta una mutación, marca `loop_bound_mutated` y devuelve
`unknown`.

### 1.3 Cota superior en condicionales

Para una rama `if` con condición `b`, cuerpo `A` y alternativa `B`, el modelo
usa

$$
T_{\text{if}} \le c_b + \max(T(A), T(B)).
$$

Es una cota superior porque el programa ejecuta exactamente una de las dos ramas.
El mejor caso se representa con `min(T(A), T(B))`. La condición puede depender de
los datos, por lo que un `if` nunca se declara `exact` aunque ambas ramas tengan
el mismo costo. La misma lógica se aplica a `break` y `return` dentro de un
ciclo: se conserva la cota superior y se documenta que el mejor caso puede ser
menor.

### 1.4 Anidamiento constante

El número de niveles sintácticos no determina el grado del polinomio. Si el
ciclo interno tiene una cota constante `k`, entonces

$$
T(n) = \sum_{i=1}^{n} \sum_{j=1}^{k} 1 = k n,
$$

que es lineal en `n`. El analizador deriva la expresión de la cota interna antes
de decidir el grado; no cuenta meramente `for` anidados.

## 2. Contraejemplos que limitan el modelo

| Contraejemplo | Por qué rompe una regla ingenua | Respuesta del analizador |
| --- | --- | --- |
| `for i in range(n): for j in range(5): ...` | Dos niveles de anidamiento no implican `O(n^2)` | Suma la cota constante y produce `5n`, grado 1 |
| `list.insert(0, x)` dentro de un ciclo | Parece una operación unitaria, pero desplaza `n` elementos | Costo `O(n)` por llamada; el total puede ser cuadrático |
| `x in list` dentro de un ciclo | La pertenencia en lista es lineal, no constante | Costo `O(n)` por consulta |
| Concatenación de cadenas en un ciclo | `s = s + t` copia la cadena acumulada | Costo `O(\|s1\| + \|s2\|)` y posible crecimiento cuadrático |
| Enteros de precisión arbitraria | Una suma de enteros enormes no es una operación RAM unitaria | El modelo asume enteros acotados; los tamaños enormes quedan fuera del costo unitario |
| `while n > 0: n -= 1` | La terminación depende de una invariante no demostrada | `unbounded_loop` y `unknown` |
| `for i in range(n): n = n + 1` | La cota cambia durante la ejecución | `loop_bound_mutated` y `unknown` |
| `for i in range(0, n, step)` con `step` no constante | El número de iteraciones no es derivable | `non_constant_step` y `unknown` |
| `eval("...")` / `exec("...")` | El AST no describe el código ejecutado | `dynamic_construct` y `unknown` |
| `break`/`return` dentro de un ciclo | La frecuencia real depende de los datos | Cota superior con supuesto explícito, no igualdad exacta |

## 3. Dos límites fundamentales

### 3.1 Validar ejemplos no demuestra la corrección general

Una suite de casos comprueba que el analizador coincide con E02 en esos casos,
bajo sus supuestos. No demuestra que el analizador sea correcto para todo
programa del subconjunto. La validación es **evidencia empírica de conformidad**,
no una prueba formal del analizador ni del programa.

Por eso la suite reporta casos, diagnósticos y desacuerdos, pero no publica una
probabilidad de corrección ni un porcentaje de "verdad".

### 3.2 Un `timeout` en ejecución no prueba no terminación

Si un programa supera el límite de tiempo del runner, sólo se sabe que esa
ejecución no terminó dentro del presupuesto. Puede deberse a una entrada
adversarial, una máquina lenta, una cota mal elegida o una implementación
ineficiente. No es una prueba de que el programa no termine, y el analizador no
lo registra como `∞`.

La distinción es la misma que separa `unknown` de `O(1)`: `unknown` significa
"no se puede concluir con las reglas actuales", no "costo constante" ni
"divergencia".

## 4. Validación cruzada M02 frente a E02

La suite compartida vive en
`backend/src/services/mathAnalysis/sharedValidationCases.ts` y se ejecuta con
`runValidationSuite`. Para cada caso:

1. M02 deriva una expresión simbólica y la expone por bloque;
2. E02 aporta conteos observados con `bindings` concretos;
3. un evaluador aritmético seguro sustituye los símbolos y compara.

El evaluador **no usa `eval` ni `new Function`**. Implementa un tokenizador y un
parser recursivo para números, variables, `+`, `-`, `*`, `/`, `//`, `**`,
paréntesis y funciones permitidas (`log`, `sqrt`, `abs`, `Max`, `Min`, `floor`,
`ceiling`, `exp`). Las funciones desconocidas y los símbolos no ligados producen
un error controlado.

### 4.1 Modos de comparación

| Modo | Condición de éxito |
| --- | --- |
| `exact_equality` | `valor_simbólico(bindings) == observado` (tolerancia numérica `1e-9`) |
| `upper_bound_inequality` | `observado <= valor_simbólico(bindings)` |
| `unsupported_rejection` | El analizador reporta la razón no soportada esperada |

### 4.2 Diagnósticos de desacuerdo

Cada desacuerdo produce un `ValidationDisagreementDiagnostic` con:

- `blockId`, `blockKind` y `blockLabel` del bloque objetivo;
- `sourceSpan` del bloque en el código original;
- `input` con los `bindings` exactos que fallaron;
- `expected`, `observed`, `mode` y un `detail` legible.

El test de discrepancia intencional comprueba que el diagnóstico apunta al mismo
`blockId` del ciclo triangular y conserva el `input` usado.

### 4.3 Cobertura compartida

La suite incluye, como mínimo:

- `n = 0` y `n = 1` en un ciclo lineal;
- `range(5, 2)`, un rango vacío;
- dos ciclos secuenciales `n + m`;
- dos entradas del mismo tamaño `n` con mejor y peor caso, comparadas contra una
  cota superior;
- el ciclo triangular `n(n-1)/2`;
- rechazo de mutación de cotas (`loop_bound_mutated`);
- rechazo de llamadas dinámicas (`dynamic_construct`).

## 5. Separación de los tres pilares

`runThreePillarDemo` genera un reporte con campos independientes:

| Pilar | Campo | Qué afirma | Qué no afirma |
| --- | --- | --- | --- |
| Deductivo | `symbolic` | Una fórmula derivada del AST bajo supuestos | No mide tiempo real |
| Empírico | `empirical` | Conteos E02 y tiempos E04 crudos | No son una fórmula ni una probabilidad |
| Ajuste | `fitted` | Compatibilidad con una curva candidata en un rango | No demuestra la complejidad fuera del rango |

El ajuste experimental de M03 nunca se presenta como demostración. Su
`summaryStatement` siempre incluye el rango probado y la advertencia de que la
compatibilidad no está demostrada fuera de ese rango. Tampoco convierte el error
de ajuste en una probabilidad de complejidad: MAPE y NRMSE son métricas de error,
no probabilidades.

## 6. Límites operacionales

- El analizador lee el código por `stdin` y responde por `stdout`; no ejecuta el
  programa.
- Requiere CPython 3.9+ y SymPy. En Docker se instala `python3-sympy`.
- El wrapper TypeScript valida estrictamente la salida con Zod antes de
  devolverla.
- Un error de sintaxis se informa como error de entrada (HTTP 422), no como una
  fórmula `unknown`.
- El análisis tiene un presupuesto de tiempo configurable
  (`MATH_ANALYZER_TIMEOUT_MS`, por defecto 60 s) y un límite de tamaño de salida.
