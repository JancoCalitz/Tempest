import styles from './AboutPrivacy.module.css'

/** What leaves the browser, and to whom. Kept factual and short. */
export function AboutPrivacy() {
  return (
    <div className={styles.about}>
      <p>
        Tempest has no accounts, no server of its own and no analytics. To fetch data, your browser sends the place you
        search for, or the coordinates you select, directly to{' '}
        <a href="https://open-meteo.com/en/terms" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>
        . Search text also goes to{' '}
        <a href="https://photon.komoot.io/" target="_blank" rel="noreferrer">
          Photon
        </a>
        , which finds suburbs, streets and addresses in{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          OpenStreetMap
        </a>{' '}
        (© OpenStreetMap contributors), with your selected place rounded to about 10 km so nearby streets come first.
        Selected coordinates also go to the national weather service that covers it (US, Canada or Germany) for warnings. South African
        warnings come through Tempest’s own relay on Cloudflare (or a copy published with the site), which return every
        warning in force, so no coordinates are sent for them. Globe imagery comes
        from Cesium ion, or from a low-resolution map bundled with the app when ion is unavailable. The rain-now and
        satellite layers load map tiles from{' '}
        <a href="https://librewxr.net/" target="_blank" rel="noreferrer">
          LibreWXR
        </a>{' '}
        for the area in view, without your selected place.
      </p>
      <p>
        “Use my location” asks your browser for permission first. The position is rounded to about 1 km and then used like
        any other place. A shared link contains the place’s name and coordinates, so a link to an
        address shows that address.
      </p>
      <p>Units, your last selected place, saved places, display settings, fishing limits and loaded normals are kept in this browser only.</p>
      <p>
        Tempest is a personal, non-commercial project and not a warning authority.{' '}
        <a href="https://github.com/JancoCalitz/Tempest#known-limitations" target="_blank" rel="noreferrer">
          Known limitations
        </a>
      </p>
    </div>
  )
}
