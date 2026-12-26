// Project files can come from anywhere, and their values end up in SVG that is put into the page as markup.
import test from 'node:test'
import assert from 'node:assert/strict'
import { FILL_FX, shapeBody, shapeSvgMarkup } from '../src/core/shapes'
import { diagramSvg } from '../src/core/diagram'
import { chartSvg } from '../src/core/anChart'
import { treeSvg, sampleTree } from '../src/core/mcdm/decisionTree'

const EVIL = 'q" x-pwn="1"><x-pwn>'
const clean = (svg: string, what: string) => assert.ok(!/<x-pwn|q" x-pwn/.test(svg), `${what}: ${svg.slice(Math.max(0, svg.search(/x-pwn/) - 80)).slice(0, 160)}`)
const base = { type: 'rect', fill: '#123456', stroke: '#000000', strokeW: 2, opacity: 1 }
const part = { type: 'ellipse', x: 0, y: 0, w: 1, h: 1, rotate: 0 }

test('shapes: no value from a file can add markup', () => {
  const fields = ['type', 'fill', 'fill2', 'stroke', 'strokeW', 'opacity', 'dash', 'rotate', 'angle', 'fillAlpha', 'textSize', 'textColor', 'text', 'metal', 'fx', 'op']
  for (const fx of FILL_FX) for (const f of fields) {
    const st = { ...base, fx, [f]: EVIL } as never
    clean(shapeSvgMarkup(st, 100, 60), `export ${fx}.${f}`)
    if (f !== 'text' && f !== 'textColor' && f !== 'textSize') clean(shapeBody(st, 100, 60), `body ${fx}.${f}`)
  }
  for (const op of ['union', 'combine', 'subtract', 'intersect']) for (const f of ['type', 'x', 'y', 'w', 'h', 'rotate']) {
    clean(shapeBody({ ...base, op, parts: [part, { ...part, [f]: EVIL }] } as never, 100, 60), `merged ${op}.${f}`)
  }
})

test('shapes: ordinary colours are kept', () => {
  for (const c of ['#4f46e5', '#fff', 'none', 'red', 'rgba(0, 0, 0, .5)', 'hsl(215 70% 40%)', 'var(--accent, #2a78d6)'])
    assert.ok(shapeBody({ ...base, type: 'rect', fill: c }, 10, 10).includes(`fill="${c}"`), c)
})

test('flowchart, analysis chart and decision tree escape what people type', () => {
  const colours = { node: '#fff', stroke: '#000', text: '#000', line: '#000', accent: '#00f', bg: '#fff' }
  const code = [
    'flowchart TD', `A["${EVIL}"] -->|${EVIL}| B`, `subgraph G[${EVIL}]`, 'B', 'end',
    `style A fill:${EVIL},stroke:${EVIL},color:${EVIL}`, `linkStyle 0 stroke:${EVIL},stroke-width:${EVIL}`,
    `click A "${EVIL}"`, `%% icon A ${EVIL}`, `%% image B png ${EVIL}`,
  ].join('\n')
  clean(diagramSvg(code, colours).svg, 'flowchart')
  clean(chartSvg({ kind: 'hist', title: EVIL, xLabel: EVIL, yLabel: EVIL, values: [1, 2, 3] }), 'analysis chart')
  const tree = sampleTree(false)
  tree.root.label = EVIL
  tree.root.edges[0].label = EVIL
  clean(treeSvg(tree, { policy: new Set(), prob: new Map(), value: new Map() } as never), 'tree')
})
