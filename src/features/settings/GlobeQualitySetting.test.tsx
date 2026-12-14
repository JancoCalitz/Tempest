import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { GLOBE_QUALITY_KEY, loadGlobeQuality, resetGlobeQualityCache } from '../globe/globeQuality'
import { GlobeQualitySetting } from './GlobeQualitySetting'

beforeEach(() => {
  localStorage.clear()
  resetGlobeQualityCache()
})

describe('GlobeQualitySetting', () => {
  it('defaults to standard and saves a reduced choice', async () => {
    render(<GlobeQualitySetting />)
    expect(screen.getByRole('radio', { name: 'Standard' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'Reduced' }))
    expect(screen.getByRole('radio', { name: 'Reduced' })).toBeChecked()
    expect(localStorage.getItem(GLOBE_QUALITY_KEY)).toBe('reduced')
  })

  it('reads a stored choice and ignores invalid values', () => {
    expect(loadGlobeQuality({ getItem: () => 'reduced' })).toBe('reduced')
    expect(loadGlobeQuality({ getItem: () => 'ultra' })).toBe('standard')
    expect(loadGlobeQuality({ getItem: () => null })).toBe('standard')
  })
})
