import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/Button'
import { CloseIcon, SettingsIcon } from '../../components/icons'
import { Section } from '../../components/Section'
import { AboutPrivacy } from './AboutPrivacy'
import { GlobeQualitySetting } from './GlobeQualitySetting'
import styles from './SettingsButton.module.css'
import { UnitsSettings } from './UnitsSettings'

/** Units, display and privacy, one press away from every section. */
export function SettingsButton() {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    // A native modal dialog: focus trap, Escape and focus return come free.
    if (open) dialog.current?.showModal()
  }, [open])

  return (
    <>
      <Button className={styles.trigger} icon aria-label="Settings" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <SettingsIcon />
      </Button>
      {open && (
        <dialog
          ref={dialog}
          className={styles.dialog}
          aria-labelledby="settings-title"
          onClose={() => setOpen(false)}
          // A press on the backdrop lands on the dialog element itself.
          onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        >
          <div className={styles.inner}>
            <div className={styles.header}>
              <h2 id="settings-title" className={styles.title}>
                Settings
              </h2>
              <Button variant="quiet" size="sm" icon aria-label="Close settings" onClick={() => dialog.current?.close()}>
                <CloseIcon />
              </Button>
            </div>
            <div className={styles.body}>
              <Section heading="Units">
                <UnitsSettings />
              </Section>
              <Section heading="Display">
                <GlobeQualitySetting />
              </Section>
              <Section heading="About and privacy">
                <AboutPrivacy />
              </Section>
            </div>
          </div>
        </dialog>
      )}
    </>
  )
}
