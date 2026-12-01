/* Recorrido de la sustentación (20 minutos) y etapas clave del proceso. Son datos: el modo exposición los lee para
   construir la barra inferior, reducir la navegación y llevar cada paso a una pestaña y a un estado concretos. */
import type { Pestana } from '../estado/tienda'
import { lecturaExterna } from '../lib/validacion'
import type { PanelValidacion } from '../tipos/validacion'

/** Etapas que se muestran con el conmutador «Etapas clave» (las que existan en el ciclo). */
export const ETAPAS_CLAVE: readonly string[] = ['compuestos', 'ruido', 'umbral', 'segmentacion', 'fourier', 'textura', 'calor', 'clasificacion']

export interface AnclaPaso {
  /** id del elemento al que se desplaza la pantalla. */
  id: string
  titulo: string
}

export interface PasoRecorrido {
  id: string
  titulo: string
  /** Tiempo sugerido dentro de los 20 minutos. */
  tiempo: string
  pestana: Pestana
  /** Etapa que se abre en Proceso. */
  etapa?: string
  /** Vista de la etapa que se muestra al llegar (si no, la comparación principal). */
  vista?: string
  /** Corrida que se activa: ciclo y ventana. */
  ciclo?: string
  ventana?: string
  /** Secciones de la pantalla, en orden: «Siguiente» las recorre antes de pasar al paso siguiente. */
  anclas?: AnclaPaso[]
  /** «Qué decir»: una o dos líneas sobre lo que hay en la pantalla. Sin cifras escritas a mano. */
  guion: string
  /** Frase con cifras leída del panel de validación (se añade al guion si el panel está cargado). */
  dato?: (panel: PanelValidacion) => string | null
}

export const RECORRIDO: PasoRecorrido[] = [
  {
    id: 'problema',
    titulo: 'Problema y alcance',
    tiempo: '0–2 min',
    pestana: 'resumen',
    anclas: [{ id: 'res-inicio', titulo: 'Encabezado' }],
    guion:
      'Qué se quiere: describir la textura visual de los lotes agropecuarios con imagen satelital. Qué no se afirma: «textura fina» es una apariencia compatible con coca, no una confirmación, y no hay verdad de terreno.',
  },
  {
    id: 'flujo',
    titulo: 'Cómo funciona',
    tiempo: '2–3 min',
    pestana: 'resumen',
    anclas: [{ id: 'res-flujo', titulo: 'Flujo' }],
    guion:
      'Seis bloques en orden: adquisición, realce y filtrado, índices, segmentación en lotes, rasgos y clasificación. Desde la segmentación todo se mide por lote, no por píxel.',
  },
  {
    id: 'adquisicion',
    titulo: 'Adquisición y nubes',
    tiempo: '3–4 min',
    pestana: 'proceso',
    etapa: 'compuestos',
    guion:
      'A la izquierda, la escena cruda con nubes; a la derecha, el compuesto. Cloud Score+ enmascara cada escena píxel a píxel y la mediana temporal, un filtro de orden en el eje del tiempo, deja una imagen despejada.',
  },
  {
    id: 'segmentacion',
    titulo: 'Segmentación en lotes',
    tiempo: '4–6 min',
    pestana: 'proceso',
    etapa: 'segmentacion',
    guion:
      'Transformada de cuenca con marcadores sobre el gradiente multibanda; después un grafo de adyacencia fusiona las regiones vecinas parecidas. El resultado son los lotes: la unidad de todo lo que sigue.',
  },
  {
    id: 'frecuencia',
    titulo: 'Textura y frecuencia',
    tiempo: '6–7 min',
    pestana: 'proceso',
    etapa: 'fourier',
    vista: 'espectro',
    guion:
      'El espectro de Fourier muestra el límite del sensor: con píxel de 10 m no hay frecuencias que resuelvan un surco. Por eso la textura fina se lee en la imagen de 0,6 m y se resume en rasgos por lote.',
  },
  {
    id: 'mapa',
    titulo: 'Resultado en el mapa',
    tiempo: '7–8 min',
    pestana: 'zonas',
    ciclo: 'c1',
    ventana: 'catatumbo_a',
    guion:
      'Cada lote lleva la clase de textura que predice el modelo y el mapa de calor resume dónde se concentra la textura fina. Un clic sobre un lote muestra sus rasgos y su probabilidad.',
  },
  {
    id: 'vivo',
    titulo: 'En vivo',
    tiempo: '8–9 min · prueba: 12–19',
    pestana: 'vivo',
    guion:
      'El mismo flujo sobre una zona de 2 km con el modelo congelado. Hay zonas preparadas para abrir de inmediato; si se pide una prueba, se recalcula una zona o se analiza otra coordenada.',
  },
  {
    id: 'metricas',
    titulo: 'Alternativas y métricas',
    tiempo: '9–12 min',
    pestana: 'validacion',
    anclas: [
      { id: 'val-externa', titulo: 'Prueba externa' },
      { id: 'val-alternativas', titulo: 'Alternativas' },
    ],
    guion: 'El modelo congelado se mide en ventanas que no vio, frente a la respuesta trivial y al acuerdo entre personas. Después, las alternativas probadas y su veredicto.',
    dato: (panel) => (panel.prueba_externa ? (lecturaExterna(panel.prueba_externa, panel.etiquetas?.kappa)[0] ?? null) : null),
  },
  {
    id: 'cierre',
    titulo: 'Límites y cierre',
    tiempo: '19–20 min',
    pestana: 'resumen',
    anclas: [{ id: 'res-balance', titulo: 'Balance y límites' }],
    guion:
      'Lo que funcionó y lo que no, cada punto con su cifra. Límites: la referencia son lecturas visuales, no terreno, y el acuerdo entre personas fija el techo. El resultado es un mapa de texturas, no de cultivos.',
  },
]

/** Pestañas que quedan a la vista en la barra lateral durante la exposición (en el orden del recorrido). */
export const PESTANAS_RECORRIDO: Pestana[] = [...new Set(RECORRIDO.map((p) => p.pestana))]
