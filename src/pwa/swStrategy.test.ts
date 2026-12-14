import { describe, expect, it } from 'vitest'
import { swStrategy } from './swStrategy'

const scope = 'https://jancocalitz.github.io/Tempest/'
const get = (url: string, mode = 'cors') => swStrategy({ url, method: 'GET', mode }, scope)

describe('swStrategy', () => {
  it('fetches the app page network-first', () => {
    expect(get(scope, 'navigate')).toBe('network-first')
    expect(get(`${scope}index.html`, 'navigate')).toBe('network-first')
    expect(get(`${scope}#/forecasts`, 'navigate')).toBe('network-first')
  })

  it('caches hashed build assets, Cesium static files and icons', () => {
    expect(get(`${scope}assets/index-D_zgy_Mg.js`)).toBe('cache-first')
    expect(get(`${scope}cesium/Workers/createVerticesFromHeightmap.js`)).toBe('cache-first')
    expect(get(`${scope}cesium/Assets/Textures/NaturalEarthII/0/0/0.jpg`)).toBe('cache-first')
    expect(get(`${scope}icons/icon-192.png`)).toBe('cache-first')
    expect(get(`${scope}manifest.webmanifest`)).toBe('cache-first')
  })

  it('never caches weather, warnings or other origins', () => {
    expect(get('https://api.open-meteo.com/v1/forecast?latitude=1&longitude=2')).toBe('none')
    expect(get('https://api.weather.gov/alerts/active?point=40,-75')).toBe('none')
    expect(get('https://assets.ion.cesium.com/some/tile')).toBe('none')
    expect(get('https://jancocalitz.github.io/Other/assets/x.js')).toBe('none')
  })

  it('ignores non-GET requests, query strings and unknown paths', () => {
    expect(swStrategy({ url: `${scope}assets/a.js`, method: 'POST', mode: 'cors' }, scope)).toBe('none')
    expect(get(`${scope}assets/a.js?v=2`)).toBe('none')
    expect(get(`${scope}sw.js`)).toBe('none')
    expect(get(`${scope}other.html`, 'navigate')).toBe('none')
  })
})
