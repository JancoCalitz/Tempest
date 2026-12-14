import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UnitsProvider } from '../../app/units'
import { useUnits } from '../../app/unitsContext'
import { UNITS_STORAGE_KEY } from '../../app/unitsStorage'
import { formatTemperature } from '../../utils/units'
import { UnitsSettings } from './UnitsSettings'

function Reading() {
  const { units } = useUnits()
  return <output data-testid="reading">{formatTemperature(20, units.temperature)}</output>
}

function setup() {
  render(
    <UnitsProvider>
      <UnitsSettings />
      <Reading />
    </UnitsProvider>,
  )
}

beforeEach(() => localStorage.clear())

describe('UnitsSettings', () => {
  it('starts metric and switches a single unit', async () => {
    setup()
    expect(screen.getByRole('radio', { name: '°C' })).toBeChecked()
    expect(screen.getByTestId('reading')).toHaveTextContent('20 °C')

    await userEvent.click(screen.getByRole('radio', { name: '°F' }))
    expect(screen.getByTestId('reading')).toHaveTextContent('68 °F')
    expect(screen.getByRole('radio', { name: 'km/h' })).toBeChecked()
  })

  it('applies presets and persists the choice', async () => {
    setup()
    expect(screen.getByRole('button', { name: 'Metric' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Imperial' }))
    expect(screen.getByRole('radio', { name: 'mph' })).toBeChecked()
    expect(screen.getByRole('radio', { name: '12-hour' })).toBeChecked()
    expect(JSON.parse(localStorage.getItem(UNITS_STORAGE_KEY) ?? '{}')).toMatchObject({ temperature: 'f' })
  })

  it('groups each unit with a legend', () => {
    setup()
    expect(screen.getByRole('group', { name: 'Wind' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Clock' })).toBeInTheDocument()
  })

  it('still works for the visit when the browser blocks storage', async () => {
    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    setup()
    expect(screen.getByTestId('reading')).toHaveTextContent('20 °C')
    await userEvent.click(screen.getByRole('radio', { name: '°F' }))
    expect(screen.getByTestId('reading')).toHaveTextContent('68 °F')
    spy.mockRestore()
  })
})
